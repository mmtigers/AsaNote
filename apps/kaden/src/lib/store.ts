"use client";

import { useSyncExternalStore } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { applyOps, createHome, deleteHome, loadHome } from "./db/home";
import { photoPath, removePhotoFiles, uploadPhoto } from "./db/photos";
import { addPhoto, parseState, randomId, type KadenState } from "./state";
import { diffState, prepareForServer } from "./sync";
import { APP_ID } from "./appConfig";

// 家の状態の置き場所(docs/SPEC.md §9.4)。正はサーバー(kaden_ 表)。画面はここから読み、操作はここを通す。
// 操作は、まず画面の状態を変え、変わった行だけをサーバーへ送る。送れなかったら、エラーを出してサーバーの状態に読み直す。

// v0.1・v0.2 が記録を置いていた端末のキー(§9.5)。家が無いときに、家電だけを取り込む。端末の記録は消さない(書き出せるように残す)。
// **キーは変えない**(appStorageKeys.test.ts で固定)。
export const STATE_KEY = `${APP_ID}:state`;
export const STATE_EVENT = `${APP_ID}:state-changed`;
/** 1ファイルのプロトタイプ(docs/mock.html の旧版)が使っていたキー。 */
const LEGACY_KEYS = ["kaden-note-v1", "kaden-jinji-v1"];

export type KadenStatus =
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "empty" } // ログインしているが、見える家がまだ無い(はじめるを出す)
  | { kind: "ready" }
  | { kind: "error"; message: string };

interface Snapshot {
  status: KadenStatus;
  state: KadenState | null;
  /** 書き込みに失敗したときの知らせ(画面の上に出す)。 */
  notice: string | null;
}

let snap: Snapshot = { status: { kind: "loading" }, state: null, notice: null };
let homeId: string | null = null;
let userId: string | null = null;
const listeners = new Set<() => void>();
let queue: Promise<void> = Promise.resolve();
let pending = 0;

function set(next: Partial<Snapshot>) {
  snap = { ...snap, ...next };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const SERVER_SNAP: Snapshot = { status: { kind: "loading" }, state: null, notice: null };

function useSnapshot(): Snapshot {
  return useSyncExternalStore(subscribe, () => snap, () => SERVER_SNAP);
}

/** 今の家の状態。読み込み中・未ログイン・家が無いときは null(画面は Shell が出し分ける)。 */
export function useKadenState(): KadenState | null {
  const s = useSnapshot();
  return s.status.kind === "ready" ? s.state : null;
}

export function useKadenStatus(): { status: KadenStatus; notice: string | null } {
  const s = useSnapshot();
  return { status: s.status, notice: s.notice };
}

export function dismissNotice() {
  set({ notice: null });
}

// ---- 端末の記録(v0.1)の取り込み ----

function readLocal(): KadenState | null {
  for (const key of [STATE_KEY, ...LEGACY_KEYS]) {
    try {
      const s = parseState(window.localStorage.getItem(key));
      if (s && s.emps.length) return s;
    } catch {
      // 読めない環境では、取り込むものは無いとみなす
    }
  }
  return null;
}

/** この端末に残る前のバージョンの記録を消す(ログアウト・退会・設定の「消す」)。取り込んだだけでは消さない。 */
export function clearLocalRecords() {
  for (const key of [STATE_KEY, ...LEGACY_KEYS]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // 消せない環境では何もしない
    }
  }
}

/** 書き出し用。この端末に残っている前のバージョンの記録があれば返す(§9.5)。 */
export function leftoverLocalRecords(): KadenState | null {
  return readLocal();
}

const newId = () => randomId();

// ---- 読み込み ----

let loadSeq = 0;

/** ログインの状態が変わったとき(Shell から)。null は未ログイン。 */
export async function setUser(id: string | null): Promise<void> {
  if (id === userId && snap.status.kind !== "loading" && snap.status.kind !== "error") return;
  userId = id;
  homeId = null;
  if (!id) {
    set({ status: { kind: "signedOut" }, state: null });
    return;
  }
  await reload({ migrate: true });
}

/** サーバーの状態に読み直す。migrate なら、家が無いときに端末の記録を取り込む。 */
export async function reload({ migrate = false } = {}): Promise<void> {
  if (!userId) return;
  const seq = ++loadSeq;
  try {
    let loaded = await loadHome();
    if (!loaded && migrate) {
      const local = readLocal();
      if (local) {
        const prepared = prepareForServer(local, newId);
        const id = newId();
        await createHome(prepared, id);
        loaded = await loadHome();
      }
    }
    if (seq !== loadSeq) return;
    homeId = loaded?.homeId ?? null;
    set(loaded ? { status: { kind: "ready" }, state: loaded.state } : { status: { kind: "empty" }, state: null });
  } catch (e) {
    if (seq !== loadSeq) return;
    console.error(e);
    reportHandledError("kaden/load", e);
    set({ status: { kind: "error", message: describeErrorForUser(e, "読み込みに失敗しました") } });
  }
}

/** 画面に戻ったとき(家族の変更を拾う)。送りかけの変更があるときは、送り終えてから。 */
export function refreshIfIdle() {
  if (pending === 0 && snap.status.kind === "ready") void reload();
}

// ---- 書き込み ----

/** 送り終える前に閉じようとしたら、ブラウザの確認を出す(#708)。列はメモリの中だけにあり、閉じると送れないため。 */
function warnBeforeUnload(e: BeforeUnloadEvent) {
  e.preventDefault();
}

// 送るものが無い間は外しておく(付けたままだと、確認は出なくても、ブラウザの「戻る」の高速表示が効かなくなることがある)。
function trackPending(delta: 1 | -1) {
  pending += delta;
  if (typeof window === "undefined") return;
  if (pending > 0) window.addEventListener("beforeunload", warnBeforeUnload);
  else window.removeEventListener("beforeunload", warnBeforeUnload);
}

/** 書き込みを順に1つずつ流す。task の結果(失敗も)を、そのまま呼び出し元へ返す。 */
function runQueued<T>(task: () => Promise<T>): Promise<T> {
  trackPending(1);
  const run = queue.then(task).finally(() => trackPending(-1));
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** 書き込みを流す。失敗したら知らせを出し、サーバーの状態に読み直す(呼び出し元へは失敗を返さない)。 */
function enqueue(task: () => Promise<void>, fallback: string): Promise<void> {
  return runQueued(async () => {
    try {
      await task();
    } catch (e) {
      console.error(e);
      reportHandledError("kaden/write", e);
      set({ notice: describeErrorForUser(e, fallback) });
      await reload();
    }
  });
}

/** 現在の状態(ready のときだけ)。 */
export function currentState(): KadenState {
  if (!snap.state) throw new Error("家の読み込みが終わっていません");
  return snap.state;
}

export type SaveResult = { ok: true } | { ok: false; message: string };

/**
 * 操作: 画面に出し、変わった行をサーバーへ送り、送り終わってから結果を返す(#588)。
 * 記録のフォームは、これを待ってから「残しました」を出す。失敗したら、サーバーの状態に読み直して失敗を返す
 * (画面の上の帯は出さない。入れた内容を残したフォームが、ボタンの近くに理由と「もう一度送る」を出す)。
 * もう一度送るときに同じ記録が二重にならないよう、呼び出し元は足す行の id を決めておき、読み直したあとの状態にその行があれば足さない。
 */
export function commitState(fn: (s: KadenState) => KadenState, fallback = "保存できませんでした"): Promise<SaveResult> {
  const prev = currentState();
  const next = fn(prev);
  const id = homeId;
  set({ state: next });
  const ops = id ? diffState(id, prev, next) : [];
  if (!id || !ops.length) return Promise.resolve({ ok: true });
  return runQueued(async (): Promise<SaveResult> => {
    try {
      await applyOps(id, ops);
      return { ok: true };
    } catch (e) {
      console.error(e);
      reportHandledError("kaden/write", e);
      await reload();
      return { ok: false, message: describeErrorForUser(e, fallback) };
    }
  });
}

/**
 * 操作: フォームの無いもの(お手入れの「やった」・消す)。すぐ画面に出し、サーバーへ送り終えたら true を返す(#708)。
 * 「残しました」「消しました」は、true を待ってから出す。送れなかったら、画面の上の帯で理由を知らせ、サーバーの状態に戻して false を返す。
 */
export async function updateState(fn: (s: KadenState) => KadenState, fallback = "保存できませんでした"): Promise<boolean> {
  const saved = await commitState(fn, fallback);
  if (!saved.ok) set({ notice: saved.message });
  return saved.ok;
}

/** 写真を送り、できごとに付ける。実体を先に送り、送れたら行を足す(行は、できごとの行のあとに送られる)。行まで送り終えてから結果を返す。 */
export async function attachPhoto(eventId: string, blob: Blob): Promise<boolean> {
  if (!userId) return false;
  const photoId = newId();
  const path = photoPath(userId, eventId, photoId);
  try {
    await uploadPhoto(path, blob);
  } catch (e) {
    console.error(e);
    reportHandledError("kaden/photo-upload", e);
    set({ notice: describeErrorForUser(e, "写真を送れませんでした") });
    return false;
  }
  return updateState((s) => addPhoto(s, { id: photoId, event: eventId, path }), "写真を送れませんでした");
}

/** 自分のフォルダの写真の実体だけを消す(家族が送った写真は、行が消えたあとは消せない。Storage の権限)。失敗は知らせない。 */
async function removeOwnPhotoFiles(paths: readonly string[]): Promise<void> {
  const own = userId ? paths.filter((p) => p.startsWith(`${userId}/`)) : [];
  if (!own.length) return;
  try {
    await removePhotoFiles(own);
  } catch (e) {
    console.warn("写真の実体を消せませんでした", e);
    reportHandledError("kaden/photo-remove", e);
  }
}

/** 作りかけ・戻すための家を消す。消せなくても、古い家は先に作られているので、画面には古い家が出る(loadHome)。 */
async function discardHome(id: string): Promise<void> {
  try {
    await deleteHome(id);
  } catch (e) {
    console.error(e);
    reportHandledError("kaden/save-rollback", e);
  }
}

/**
 * はじめる・読み込み: 新しい家として送る(今の家があれば置き換える。#483)。
 * 新しい家を作り切ってから古い家を消す。途中で失敗したら新しい家を消して、古い家を残す。
 * 結果は、サーバーに保存し終えてから返す(画面は、それを待ってから成功・失敗を出す)。
 * 画面の状態は先に変えない(失敗したときに、置き換えたように見えないように)。
 */
export function saveState(s: KadenState, fallback = "保存に失敗しました"): Promise<SaveResult> {
  const prepared = prepareForServer(s, newId);
  return runQueued(async (): Promise<SaveResult> => {
    // 先に並んでいた書き込みが読み直しを起こすことがあるので、家は流す直前に決める。
    const oldId = homeId;
    const oldPhotos = oldId && snap.state ? snap.state.photos.map((p) => p.path) : [];
    const id = newId();
    const fail = async (e: unknown): Promise<SaveResult> => {
      console.error(e);
      reportHandledError("kaden/save", e);
      await reload();
      return { ok: false, message: describeErrorForUser(e, fallback) };
    };
    try {
      await createHome(prepared, id);
    } catch (e) {
      await discardHome(id);
      return fail(e);
    }
    if (oldId) {
      try {
        await deleteHome(oldId);
      } catch (e) {
        await discardHome(id);
        return fail(e);
      }
    }
    await reload();
    // 読み込みは写真を引き継がない(state.ts の parseStateChecked)。古い家の写真の実体のうち、消せるものを消す(#492)。
    await removeOwnPhotoFiles(oldPhotos);
    return { ok: true };
  });
}

/** 記録をぜんぶ消す: 家を消して、はじめるに戻す。消せたら、写真の実体のうち消せるものも消す(#492)。 */
export function resetState(): Promise<void> {
  const oldId = homeId;
  const oldPhotos = snap.state ? snap.state.photos.map((p) => p.path) : [];
  homeId = null;
  set({ status: { kind: "empty" }, state: null });
  return enqueue(async () => {
    if (!oldId) return;
    await deleteHome(oldId);
    await removeOwnPhotoFiles(oldPhotos);
  }, "消せませんでした");
}

/** テスト用: 画面の上の帯の知らせ。 */
export function getNoticeForTest(): string | null {
  return snap.notice;
}

/** テスト用: 状態を初期に戻す。 */
export function resetStoreForTest() {
  snap = { status: { kind: "loading" }, state: null, notice: null };
  homeId = null;
  userId = null;
  pending = 0;
  window.removeEventListener("beforeunload", warnBeforeUnload);
  queue = Promise.resolve();
}
