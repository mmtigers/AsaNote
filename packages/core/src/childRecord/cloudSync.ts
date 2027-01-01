// あさノート・よるノートの sync.ts(端末の IndexedDB とクラウドの同期)のうち、**両アプリで同一だった部分**。
// push・pull の組み立て(どのテーブルを、どの順に、どう変換して送る・取り込むか。よるノートは写真もある)は、アプリごとに違うので
// 各アプリの sync.ts に残す。ここに置くのは、ページ送りの取得・取り込んだ記録の端末への反映・記録の送信と削除(#711)・
// 前面に戻ったときの取り込みの組み立て・同期の起動の購読・失敗の報告・件数の突き合わせ(#715)だけ(#202)。
import { reportClientError, type ClientErrorApp } from "../platform/clientErrors";
import { createResumePuller, type ResumePuller } from "./pullOnResume";
import { getSupabaseClient } from "../platform/supabase/client";

// pullの1ページあたりの取得件数。PostgRESTは1リクエストの最大行数(既定 max-rows=1000)を
// 黙って切り捨てるため、安定した順序でこの件数ずつ全ページ取得する(#55)。
// 以前はページングが無く、取得できなかった行を「クラウドから見えなくなった」と誤判定して
// ローカルから削除してしまう経路があった。
export const PULL_PAGE_SIZE = 500;

/**
 * 同期の失敗を client_errors へ送る関数を作る。画面には「同期に失敗しています」としか出ないので、原因(Supabaseのエラー内容)を
 * あとから調べられるようにするため。記録の中身は送らず、どの段階(phase)で何件失敗したかだけを付ける。
 */
export function createSyncFailureReporter(app: ClientErrorApp, appVersion: string | undefined) {
  return function reportSyncFailure(phase: string, error: unknown, count?: number) {
    reportClientError(app, "sync-failure", error, appVersion, { phase, count: count ?? null });
  };
}

/**
 * テーブルを PULL_PAGE_SIZE 件ずつ、`orderBy`・`id` の順で全ページ取得する。途中のページが失敗したら、
 * `onError` を呼んで null を返す(部分的な結果で「見えなくなった行の削除」を判定すると、取得漏れの行が消えるため)。
 */
export async function fetchAllPages<T>(
  table: string,
  orderBy: string,
  onError: (error: unknown, offset: number) => void
): Promise<T[] | null> {
  const supabase = getSupabaseClient();
  const all: T[] = [];
  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order(orderBy, { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1);
    if (error) {
      onError(error, from);
      return null;
    }
    const page = (data ?? []) as T[];
    all.push(...page);
    if (page.length < PULL_PAGE_SIZE) break;
  }
  return all;
}

/**
 * 前面に戻ったときの取り込み(#125)。前回の取り込み時刻は、起動時・ログイン時などの pullFromCloud も更新する。
 * ログイン済みかはローカルのセッションで見る(getUser はサーバーへ問い合わせるため、復帰のたびには使わない)。
 */
export function createCloudResumePuller(pull: () => Promise<unknown>): ResumePuller {
  return createResumePuller({
    pull,
    isSignedIn: async () => {
      const { data } = await getSupabaseClient().auth.getSession();
      return data.session !== null;
    },
  });
}

/**
 * 同期の多重起動を防ぎつつ、実行中に呼ばれた分を取りこぼさない実行関数を作る。
 * 実行中にもう一度呼ばれたら、今の実行の完了後にもう一度だけ実行し、その完了を返す。
 * 以前は実行中の呼び出しを黙って捨てていたため、送信中に同じ記録を保存し直すと、その保存が送られなかった。
 */
export function createCoalescedRunner(run: () => Promise<void>): () => Promise<void> {
  let current: Promise<void> | null = null;
  let rerun: Promise<void> | null = null;

  const start = (): Promise<void> => {
    const promise = run().finally(() => {
      if (current === promise) current = null;
    });
    current = promise;
    return promise;
  };

  return () => {
    if (!current) return start();
    // 再実行が始まった時点で予約を外す。再実行の最中に呼ばれた分は、さらにその次の再実行で拾う。
    const startRerun = () => {
      rerun = null;
      // 完了と再実行の間に別の呼び出しが先に始めていたら、それに相乗りする(同時に2本走らせない)。
      return current ?? start();
    };
    rerun ??= current.then(startRerun, startRerun);
    return rerun;
  };
}

/**
 * 送ったときの内容と、今の端末の行が同じか(送信の後に編集されていないか)。
 * 違う場合、新しい変更はまだ送れていないので、行を「同期済み」にしてはいけない。
 */
export function isUnchangedSinceSent<T>(current: T, sent: T): boolean {
  return JSON.stringify(current) === JSON.stringify(sent);
}

/**
 * 取り込み(pull)の開始後に送信が成功した行の ID を覚える。
 * 取り込みが読んだクラウドのスナップショットは、それらの行の送信より古い。そのため、
 * - 「クラウドに無い」と判定して端末から消さない(送ったばかりの新しい行が一時的に消えるのを防ぐ)
 * - スナップショットの古い値で端末の行を上書きしない(送ったばかりの編集が古い値に戻るのを防ぐ)
 * どちらも、スキップしても次の取り込みで整合する。
 */
export function createPushedSincePullTracker() {
  const ids = new Set<string>();
  return {
    notePushed(id: string) {
      ids.add(id);
    },
    resetForPull() {
      ids.clear();
    },
    wasPushedDuringPull(id: string): boolean {
      return ids.has(id);
    },
  };
}

interface SyncedRow {
  id: string;
  syncStatus: string;
}

/** 端末の記録の表(Dexie の Table)のうち、取り込みの反映に使う操作だけ。core は Dexie に依存しない。 */
export interface PullTargetTable<T extends SyncedRow> {
  get(id: string): PromiseLike<T | undefined>;
  put(row: T): PromiseLike<unknown>;
  bulkDelete(ids: string[]): PromiseLike<unknown>;
  where(index: "syncStatus"): { equals(value: string): { toArray(): PromiseLike<T[]> } };
}

/**
 * クラウドから**全ページ取れた**記録を、端末へ反映する(あさノート・よるノートで同じ決まり。#711)。
 * - 削除を待っている記録は復活させない。まだ送っていない(pending)記録は上書きしない。
 * - 取り込みの開始後に送った記録は、スナップショットの方が古いので、上書きも削除もしない(次の取り込みで整合する)。
 * - クラウド(RLS)から見えなくなった同期済みの記録は、端末からも消す(グループ脱退・相手や別端末での削除など)。
 * どちらも、確かめてから書く(消す)までの間に保存されると書いたばかりの内容が消えるので、同じトランザクションで行う(#703)。
 */
export async function applyPulledRecords<T extends SyncedRow>(input: {
  table: PullTargetTable<T>;
  /** table を読み書きするトランザクションの中で実行する。 */
  transaction: (run: () => Promise<void>) => PromiseLike<void>;
  rows: readonly T[];
  pendingDeleteIds: ReadonlySet<string>;
  wasPushedDuringPull: (id: string) => boolean;
}): Promise<void> {
  const { table, transaction, rows, pendingDeleteIds, wasPushedDuringPull } = input;
  for (const row of rows) {
    if (pendingDeleteIds.has(row.id)) continue;
    await transaction(async () => {
      if (wasPushedDuringPull(row.id)) return;
      const local = await table.get(row.id);
      if (local?.syncStatus === "pending") return;
      await table.put(row);
    });
  }

  const remoteIds = new Set(rows.map((r) => r.id));
  await transaction(async () => {
    const synced = await table.where("syncStatus").equals("synced").toArray();
    const stale = synced.filter((r) => !remoteIds.has(r.id) && !wasPushedDuringPull(r.id));
    await table.bulkDelete(stale.map((r) => r.id));
  });
}

/** 端末の記録の表(Dexie の Table)のうち、送信に使う操作だけ。 */
export interface PushSourceTable<T extends SyncedRow> {
  get(id: string): PromiseLike<T | undefined>;
  where(index: "syncStatus"): { equals(value: string): { toArray(): PromiseLike<T[]> } };
}

/** 送信の結果。hadWork は送るものがあったか(無ければ、同期の成否を画面へ報告しない)。 */
export interface PushResult {
  hadWork: boolean;
  hadError: boolean;
}

/**
 * 端末のまだ送っていない(pending)記録を、クラウドへ送る(あさノート・よるノートで同じ決まり。#711)。
 * - まず全件をまとめて送る。1件でもエラーになると全体が失敗するので、失敗したときだけ1件ずつ送り直し、
 *   問題のない記録まで巻き込まれないようにする。
 * - 送信中に同じ記録を保存し直していたら、新しい内容はまだ送れていないので pending のまま残す(#703)。
 */
export async function pushPendingRecords<T extends SyncedRow>(input: {
  cloudTable: string;
  table: PushSourceTable<T>;
  /** table を読み書きするトランザクションの中で実行する。 */
  transaction: (run: () => Promise<void>) => PromiseLike<void>;
  toRow: (record: T) => object;
  /**
   * 送れた記録の、端末の行を書き換える。changes は、送ったときのままなら `{ syncStatus: "synced" }`、送信中に保存し直されて
   * いたら空(pending のまま残す)。送った事実として必ず書く値(よるノートの userId)は、呼び出し側で足す。
   */
  updateSent: (id: string, changes: { syncStatus?: "synced" }) => PromiseLike<unknown>;
  notePushed: (id: string) => void;
  reportFailure: (phase: string, error: unknown, count?: number) => void;
}): Promise<PushResult> {
  const { cloudTable, table, transaction, toRow, updateSent, notePushed, reportFailure } = input;
  const pending = await table.where("syncStatus").equals("pending").toArray();
  if (pending.length === 0) return { hadWork: false, hadError: false };

  const markSynced = (sent: readonly T[]) =>
    transaction(async () => {
      for (const record of sent) {
        const current = await table.get(record.id);
        if (!current) continue;
        notePushed(record.id);
        await updateSent(record.id, isUnchangedSinceSent(current, record) ? { syncStatus: "synced" } : {});
      }
    });

  const supabase = getSupabaseClient();
  const { error } = await supabase.from(cloudTable).upsert(pending.map(toRow));
  if (!error) {
    await markSynced(pending);
    return { hadWork: true, hadError: false };
  }

  console.warn(`${cloudTable}の一括同期に失敗しました(${pending.length}件)。1件ずつ再試行します:`, error);
  reportFailure("push-records-bulk", error, pending.length);
  let hadError = false;
  for (const record of pending) {
    const { error: rowError } = await supabase.from(cloudTable).upsert(toRow(record));
    if (rowError) {
      console.warn(`${cloudTable}の同期に失敗しました(id=${record.id}):`, rowError);
      reportFailure("push-record", rowError);
      hadError = true;
    } else {
      await markSynced([record]);
    }
  }
  return { hadWork: true, hadError };
}

/**
 * 端末で消した記録を、クラウドからも消す(あさノート・よるノートで同じ決まり。#711)。
 * 消せたときだけ「削除待ち」から外す。消せなければ残し、次の同期でやり直す。
 */
export async function pushPendingDeletes(input: {
  cloudTable: string;
  pendingDeletes: { toArray(): PromiseLike<{ id: string }[]>; bulkDelete(ids: string[]): PromiseLike<unknown> };
  reportFailure: (phase: string, error: unknown, count?: number) => void;
}): Promise<PushResult> {
  const { cloudTable, pendingDeletes, reportFailure } = input;
  const ids = (await pendingDeletes.toArray()).map((d) => d.id);
  if (ids.length === 0) return { hadWork: false, hadError: false };

  const { error } = await getSupabaseClient().from(cloudTable).delete().in("id", ids);
  if (error) {
    console.warn(`${cloudTable}の削除の同期に失敗しました(${ids.length}件):`, error);
    reportFailure("push-deletes", error, ids.length);
    return { hadWork: true, hadError: true };
  }
  await pendingDeletes.bulkDelete(ids);
  return { hadWork: true, hadError: false };
}

export interface RecordCounts {
  /** この端末にある記録の件数(まだ送っていないものを含む)。 */
  local: number;
  /** クラウドにあって、自分に見える記録の件数。 */
  cloud: number;
  /** まだ送れていない変更(追加・直し・削除)の件数。 */
  unsent: number;
}

/**
 * 端末とクラウドの記録の件数を突き合わせる(#715)。先に送る・取り込むを行い、そのあとで両方を数える。
 * 数えられなかったら投げる(「そろっている」と出さないため)。
 */
export async function compareRecordCounts(input: {
  table: string;
  push: () => Promise<unknown>;
  pull: () => Promise<unknown>;
  countLocal: () => PromiseLike<number>;
  countUnsent: () => PromiseLike<number>;
}): Promise<RecordCounts> {
  await input.push();
  await input.pull();
  const { count, error } = await getSupabaseClient().from(input.table).select("id", { count: "exact", head: true });
  if (error) throw error;
  if (count === null) throw new Error("件数を確かめられませんでした");
  const [local, unsent] = await Promise.all([input.countLocal(), input.countUnsent()]);
  return { local, cloud: count, unsent };
}

/**
 * 起動時とオンライン復帰時に同期をトリガーし、前面に戻ったときは(5分以上空いていれば)取り込む関数を作る。
 * オフライン中の変更をキャッシュに残したままバックグラウンドで送信するため、UI側の待ち時間は発生しない。
 * 戻り値の関数は、StrictMode や再マウントで二重に張らないよう、呼び出し側(ServiceWorkerRegister)がクリーンアップで解除する。
 */
export function createSyncListenersRegistrar(syncPendingChanges: () => Promise<unknown>, resumePuller: ResumePuller) {
  return function registerSyncListeners(): (() => void) | undefined {
    if (typeof window === "undefined") return;

    const onOnline = () => {
      void syncPendingChanges();
    };
    window.addEventListener("online", onOnline);
    const stopResumePull = resumePuller.register();

    void syncPendingChanges();

    return () => {
      window.removeEventListener("online", onOnline);
      stopResumePull();
    };
  };
}
