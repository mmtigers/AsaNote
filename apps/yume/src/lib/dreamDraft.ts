"use client";

import { APP_ID } from "@/lib/appConfig";
import type { DreamInput } from "@/lib/db/dreams";
import type { LinkDraft } from "@/lib/saveDreamMedia";

// 足す・直す画面の、入力途中の内容を、この端末に残す(docs/SPEC.md §9.3)。
// 画面を閉じても、通信できずに保存に失敗しても、次に開いたときに続きから書けるようにする。
// 利用者・ゆめごとに分けて残す(足す画面は "new"、叶った画面は "fulfill:<ゆめの id>"、コメントは "comment:<ゆめの id>")。文字とリンクだけなので localStorage に置く(写真は残さない。§11 Y33)。
// 共有端末で次の人に見せないよう、ログアウト・退会で全部消す(clearThisDevice)。
// **公開後はキーの形を変えないこと**(appStorageKeys.test.ts で固定している)。

const PREFIX = `${APP_ID}:draft:`;

export const NEW_DREAM_DRAFT = "new";

export interface DreamDraft {
  form: DreamInput;
  /** リンク(文字なので残す)。写真は残さない(§11 Y33)。 */
  links?: LinkDraft[];
  /** 足す画面で、端末で決めたゆめの id(再試行しても二重に足されないように、下書きと一緒に残す)。 */
  newId?: string;
  savedAt: string;
}

function keyOf(userId: string, dreamId: string): string {
  return `${PREFIX}${userId}:${dreamId}`;
}

export function saveDreamDraft(userId: string, dreamId: string, draft: DreamDraft): void {
  try {
    window.localStorage.setItem(keyOf(userId, dreamId), JSON.stringify(draft));
  } catch (e) {
    // 容量いっぱい・プライベートモードなど。下書きが残らないだけで、入力は続けられる。
    console.error(e);
  }
}

function isDraft(value: unknown): value is DreamDraft {
  if (!value || typeof value !== "object") return false;
  const form = (value as { form?: unknown }).form;
  if (!form || typeof form !== "object") return false;
  const f = form as Record<string, unknown>;
  return typeof f.title === "string" && typeof f.memo === "string" && typeof f.label === "string" && !!f.when && typeof f.when === "object";
}

/** その人の、そのゆめの下書き。無い・壊れていれば null。 */
export function loadDreamDraft(userId: string, dreamId: string): DreamDraft | null {
  try {
    const raw = window.localStorage.getItem(keyOf(userId, dreamId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearDreamDraft(userId: string, dreamId: string): void {
  try {
    window.localStorage.removeItem(keyOf(userId, dreamId));
  } catch (e) {
    console.error(e);
  }
}

/** 叶った画面の、入力途中の内容(叶った日と感想の文字だけ。写真は残さない。§11 Y42)。 */
export interface FulfillDraft {
  on: string;
  note: string;
  savedAt: string;
}

/** 叶った画面の下書きのキー。ゆめの下書きと同じ接頭辞にして、ログアウト・退会で一緒に消えるようにする。 */
function fulfillKeyOf(userId: string, dreamId: string): string {
  return `${PREFIX}${userId}:fulfill:${dreamId}`;
}

export function saveFulfillDraft(userId: string, dreamId: string, draft: FulfillDraft): void {
  try {
    window.localStorage.setItem(fulfillKeyOf(userId, dreamId), JSON.stringify(draft));
  } catch (e) {
    console.error(e);
  }
}

export function loadFulfillDraft(userId: string, dreamId: string): FulfillDraft | null {
  try {
    const raw = window.localStorage.getItem(fulfillKeyOf(userId, dreamId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { on, note, savedAt } = parsed as Record<string, unknown>;
    if (typeof on !== "string" || typeof note !== "string") return null;
    return { on, note, savedAt: typeof savedAt === "string" ? savedAt : "" };
  } catch {
    return null;
  }
}

export function clearFulfillDraft(userId: string, dreamId: string): void {
  try {
    window.localStorage.removeItem(fulfillKeyOf(userId, dreamId));
  } catch (e) {
    console.error(e);
  }
}

/** コメントの書きかけのキー。ゆめの下書きと同じ接頭辞にして、ログアウト・退会で一緒に消えるようにする。 */
function commentKeyOf(userId: string, dreamId: string): string {
  return `${PREFIX}${userId}:comment:${dreamId}`;
}

/** 送る前のコメントの書きかけ(文字だけ。§11 Y49)。空なら残さない。 */
export function saveCommentDraft(userId: string, dreamId: string, text: string): void {
  try {
    if (text.length === 0) window.localStorage.removeItem(commentKeyOf(userId, dreamId));
    else window.localStorage.setItem(commentKeyOf(userId, dreamId), text);
  } catch (e) {
    console.error(e);
  }
}

export function loadCommentDraft(userId: string, dreamId: string): string {
  try {
    return window.localStorage.getItem(commentKeyOf(userId, dreamId)) ?? "";
  } catch {
    return "";
  }
}

export function clearCommentDraft(userId: string, dreamId: string): void {
  saveCommentDraft(userId, dreamId, "");
}

/** この端末に残る下書きを、誰のものでも全部消す(ログアウト・退会)。 */
export function clearAllDreamDrafts(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch (e) {
    console.error(e);
  }
}
