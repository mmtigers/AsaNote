import {
  createCloudResumePuller,
  createCoalescedRunner,
  createPushedSincePullTracker,
  createSyncFailureReporter,
  createSyncListenersRegistrar,
  fetchAllPages,
  isUnchangedSinceSent,
  PULL_PAGE_SIZE,
} from "@note/core/childRecord/cloudSync";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { Outcome } from "@/constants/choices";
import type { SchoolRecord } from "@/types/models";
import type { Database } from "./database.types";
import { releases } from "@/data/releases";
import { localDb, type LocalRecord } from "./localDb";
import { reportSyncOutcome } from "./syncStatus";

const reportSyncFailure = createSyncFailureReporter("asa", releases[0]?.version);

let pulling = false;
// 取り込みの開始後に送信が成功した記録(取り込みのスナップショットには含まれない)。
const pushedRecords = createPushedSincePullTracker();

// 送信が成功した記録を「同期済み」にする。送信中にユーザーが同じ記録を保存し直していた場合は、
// 新しい内容がまだ送れていないので "pending" のまま残す(以前は無条件に "synced" にしていたため、
// その保存はクラウドへ届かず、次の取り込みで古い値に戻っていた)。
async function markRecordsSynced(sent: LocalRecord[]) {
  await localDb.transaction("rw", localDb.records, async () => {
    for (const record of sent) {
      const current = await localDb.records.get(record.id);
      if (!current) continue;
      pushedRecords.notePushed(record.id);
      if (isUnchangedSinceSent(current, record)) {
        await localDb.records.update(record.id, { syncStatus: "synced" });
      }
    }
  });
}

// pullの1ページあたりの取得件数とページ送りの取得は @note/core/childRecord/cloudSync。テストが参照するので再エクスポートする。
export { PULL_PAGE_SIZE };

// user_idはRLSのINSERT/UPDATEポリシーが要求するため必須で付与する。
// records.condition_scale 列はサーバーに残るが(#137、列の削除は #114 で行う)、アプリは
// もう扱わない。upsertのペイロードに含めない(=ON CONFLICT DO UPDATEの対象外になる)ことで、
// 過去に入力された値をnullで上書きして消さないようにしている。
function toRecordRow(record: LocalRecord, userId: string) {
  return {
    id: record.id,
    user_id: userId,
    record_date: record.recordDate,
    outcome: record.outcome ?? null,
    wake_time: record.wakeTime,
    wake_tags: record.wakeTags,
    trigger_tags: record.triggerTags,
    reason_tags: record.reasonTags,
    response_tags: record.responseTags,
    depart_time: record.departTime,
    companion: record.companion,
    handoff: record.handoff,
    memo: record.memo,
    child_id: record.childId ?? null,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

// supabase/schema.sqlとの型のズレを防ぐため、手書きせずsupabase gen types
// typescript(database.types.ts)から導出する。outcomeはDB上はただのtext列
// (アプリ側だけがOutcomeの3値に制限している)なので、生成された`string | null`
// をここでOutcomeへ絞り込む。
type CloudRecordRow = Database["public"]["Tables"]["records"]["Row"];

/**
 * Postgres の `time` 列は `HH:MM:SS`(場合により小数秒付き)で返るが、アプリ内の表現は
 * SPEC 4.1 のとおり `HH:MM` で統一している(#61)。そのまま Dexie へ入れると
 * `<input type="time">` やプレビュー文「07:30:00に出発」に秒が混入するため、pull 時に
 * 先頭5文字へ正規化する。`HH:MM` のまま返ってきた場合は何も変わらない。
 */
function normalizeTimeValue(value: string | null): string | null {
  if (!value) return value;
  return /^\d{2}:\d{2}(:|$)/.test(value) ? value.slice(0, 5) : value;
}

function fromRecordRow(row: CloudRecordRow): LocalRecord {
  const record: SchoolRecord = {
    id: row.id,
    recordDate: row.record_date,
    outcome: row.outcome as Outcome | null,
    wakeTime: normalizeTimeValue(row.wake_time),
    wakeTags: row.wake_tags ?? [],
    triggerTags: row.trigger_tags ?? [],
    reasonTags: row.reason_tags ?? [],
    responseTags: row.response_tags ?? [],
    departTime: normalizeTimeValue(row.depart_time),
    companion: row.companion,
    handoff: row.handoff,
    memo: row.memo,
    userId: row.user_id,
    childId: row.child_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return { ...record, syncStatus: "synced" };
}

// 通信回復時に呼び出し、syncStatus: "pending" の記録をクラウドへ送る。idはローカル
// 生成のUUIDをそのまま使うためupsertで冪等に扱える。
// 実行中に呼ばれたら、完了後にもう一度だけ実行する(実行中の保存を取りこぼさない)。
export const syncPendingChanges = createCoalescedRunner(runSyncPendingChanges);

async function runSyncPendingChanges() {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  // 実際に送信を試みた場合だけ結果を報告する(未ログイン/送るものが無い場合は
  // 「同期に失敗している」わけではないため、失敗カウントに影響させない)。
  let hadWork = false;
  let hadError = false;
  try {
    const supabase = getSupabaseClient();
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return; // 未ログインの間はRLSにより書き込めないため同期しない

    const pendingRecords = await localDb.records.where("syncStatus").equals("pending").toArray();

    if (pendingRecords.length > 0) {
      hadWork = true;
      const rows = pendingRecords.map((r) => toRecordRow(r, userId));
      const { error } = await supabase.from("records").upsert(rows);

      if (!error) {
        await markRecordsSynced(pendingRecords);
      } else {
        // 一括upsertは1件でもエラーになると全体が失敗するため、失敗時のみ1件ずつ
        // 再試行し、問題のない他のレコードまで巻き込まれないようにする。
        console.warn(`records一括同期に失敗しました(${pendingRecords.length}件)。1件ずつ再試行します:`, error);
        reportSyncFailure("push-records-bulk", error, pendingRecords.length);
        for (const record of pendingRecords) {
          const { error: rowError } = await supabase.from("records").upsert(toRecordRow(record, userId));
          if (rowError) {
            console.warn(`record同期に失敗しました(id=${record.id}):`, rowError);
            reportSyncFailure("push-record", rowError);
            hadError = true;
          } else {
            await markRecordsSynced([record]);
          }
        }
      }
    }

    const pendingDeletes = await localDb.pendingRecordDeletes.toArray();
    if (pendingDeletes.length > 0) {
      hadWork = true;
      const ids = pendingDeletes.map((d) => d.id);
      const { error } = await supabase.from("records").delete().in("id", ids);

      if (error) {
        console.warn(`records削除の同期に失敗しました(${ids.length}件):`, error);
        reportSyncFailure("push-deletes", error, ids.length);
        hadError = true;
      } else {
        await localDb.pendingRecordDeletes.bulkDelete(ids);
      }
    }
  } catch (error) {
    console.warn("Supabaseへの同期をスキップしました:", error);
    reportSyncFailure("push-unexpected", error);
    hadWork = true;
    hadError = true;
  } finally {
    if (hadWork) reportSyncOutcome(!hadError);
  }
}

// クラウド→ローカルの取り込み(ログイン直後・起動時・グループ参加/脱退後・前面に戻ったとき(5分以上空いていれば)に実行)。他端末
// (パートナーの端末)で記録したデータや、この端末のIndexedDBが空になった場合(再インストール等)の
// 復元に使う。ローカルにまだ送信していない変更(syncStatus: "pending")がある行は、
// クラウドの古い値で上書きしないようスキップする。
//
// recordsのSELECTポリシーは自分自身に加えて同じグループのメンバーの行も返すため、
// user_idでの絞り込みは行わずRLSに委ねる(パートナーの記録もまとめてDexieへミラーする)。
//
// 取得はPULL_PAGE_SIZE件ずつの全ページ取得で、途中のページが失敗した場合はローカルへの反映も
// 「見えなくなった行の削除」も行わない(部分的な結果で削除判定すると取得漏れ行が消えるため)。
// 前面に戻ったときの取り込み(#125)。前回の取り込み時刻は、起動時・ログイン時などの pullFromCloud も更新する。
// ログイン済みかはローカルのセッションで見る(getUser はサーバーへ問い合わせるため、復帰のたびには使わない)。
const resumePuller = createCloudResumePuller(() => pullFromCloud());

export async function pullFromCloud() {
  if (pulling) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  pulling = true;
  resumePuller.markPulled();
  pushedRecords.resetForPull();
  let hadWork = false;
  let hadError = false;
  try {
    const supabase = getSupabaseClient();
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return;

    hadWork = true;
    const remoteRecords = await fetchAllPages<CloudRecordRow>("records", "record_date", (error, offset) => {
      console.warn(`recordsのpullに失敗しました(offset=${offset}):`, error);
      reportSyncFailure("pull-page", error);
    });
    if (!remoteRecords) {
      hadError = true;
      return;
    }

    const pendingDeleteIds = new Set((await localDb.pendingRecordDeletes.toArray()).map((d) => d.id));

    for (const row of remoteRecords) {
      if (pendingDeleteIds.has(row.id)) continue;
      // 確認と書き込みの間に保存されないよう、同じトランザクションで行う。取り込みの開始後に
      // 送った記録は、スナップショットの方が古いので上書きしない(次の取り込みで整合する)。
      await localDb.transaction("rw", localDb.records, async () => {
        if (pushedRecords.wasPushedDuringPull(row.id)) return;
        const local = await localDb.records.get(row.id);
        if (local?.syncStatus === "pending") return;
        await localDb.records.put(fromRecordRow(row));
      });
    }

    // クラウド側(RLS)からもう見えなくなった記録をローカルからも削除する
    // (グループ脱退・相手による削除・別端末での削除などで可視範囲から外れた場合)。
    // 未同期(pending)の行は自分自身のローカル変更のため対象外にする。取り込みの開始後に送った行も、
    // スナップショットに含まれていないだけなので対象外にする。
    const remoteIds = new Set(remoteRecords.map((r) => r.id));
    // 候補を読んでから消すまでの間に保存されると、書いたばかりの内容ごと消えるので、同じトランザクションで行う。
    await localDb.transaction("rw", localDb.records, async () => {
      const staleRecords = (await localDb.records.where("syncStatus").equals("synced").toArray()).filter(
        (r) => !remoteIds.has(r.id) && !pushedRecords.wasPushedDuringPull(r.id)
      );
      await localDb.records.bulkDelete(staleRecords.map((r) => r.id));
    });
  } catch (error) {
    console.warn("Supabaseからの取り込みをスキップしました:", error);
    reportSyncFailure("pull-unexpected", error);
    hadWork = true;
    hadError = true;
  } finally {
    pulling = false;
    if (hadWork) reportSyncOutcome(!hadError);
  }
}

// 起動時とオンライン復帰時に同期をトリガーし、前面に戻ったときは(5分以上空いていれば)取り込む(実装は @note/core/childRecord/cloudSync)。
export const registerSyncListeners = createSyncListenersRegistrar(syncPendingChanges, resumePuller);
