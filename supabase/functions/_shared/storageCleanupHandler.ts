// cleanup-storage(写真の実体の後片づけ。#492)の本体。DB と Storage の操作を引数(store)で受け取るので、
// Vitest で「どれを消すか・どれを残すか・失敗したらどうするか」を確かめられる(storageCleanupHandler.test.ts)。
// index.ts は環境変数・合言葉の確認と、本物のクライアントの組み立てだけを行う。
//
// 写真の行が消えると、DB のトリガー(storage_cleanup_enqueue。ルートの supabase/schema.sql)が「消す予定」の表
// (storage_cleanup_queue)へバケットとパスを書く。この関数は pg_cron から定期的に呼ばれ、その表を少しずつ読んで:
//   1. 登録から MIN_AGE_MS(1時間)が過ぎた行だけを、失敗の少ない順・古い順に MAX_ROWS_PER_RUN 件まで読む。
//      すぐには消さない(ほかの端末が、消えた記録の写真をまだ表示している間に消さないように。署名付き URL の期限と同じ長さ)。
//   2. バケットごとに、そのパスを使う行がまだあるかを確かめる(STORAGE_REFERENCES の表・列)。後から同じパスの行が作られて
//      いたら、ファイルは消さずに、予定からだけ外す(その行がまた消えれば、トリガーがもう一度登録する)。
//   3. 使われていないパスを Storage API で消し(1回 STORAGE_BATCH 件まで。もう無いファイルは、消えたものとして扱われる)、
//      予定から外す。
//   4. 失敗したもの(確認・削除・予定から外すのどれか)は、失敗の回数を1つ増やして残す(次の実行で、後回しにして試す)。
//      MAX_ATTEMPTS 回失敗したものは、自動では試さない(docs/storage-cleanup.md の調べ方)。
// ログに個人の情報(パス。利用者の id を含む)は出さない(件数と、バケット・段階だけ)。

/** パスを使う行のある表と列。バケットごと。新しいバケットを足したら、ここと、その表のトリガーを足す(docs/NEW_APP.md「4. DB」)。 */
export const STORAGE_REFERENCES: Readonly<Record<string, ReadonlyArray<{ table: string; column: string }>>> = {
  // 子どもの顔写真(ルートの supabase/schema.sql)。
  "child-avatars": [{ table: "children", column: "avatar_path" }],
  // よるノートの記録の写真(apps/yoru/supabase/schema.sql)。
  "evening-photos": [{ table: "evening_photos", column: "storage_path" }],
  // かざるノートの作品の写真(本体・サムネイル・補足の写真。apps/sakuhin/supabase/schema.sql)。
  "sakuhin-works": [
    { table: "sakuhin_works", column: "image_path" },
    { table: "sakuhin_works", column: "thumb_path" },
    { table: "sakuhin_work_photos", column: "image_path" },
  ],
  // ごはんノートのスクショ・記録の写真(apps/gohan/supabase/schema.sql)。
  "gohan-photos": [
    { table: "gohan_shots", column: "image_path" },
    { table: "gohan_logs", column: "photo_path" },
  ],
  // ゆめノートの写真(apps/yume/supabase/schema.sql)。
  "yume-photos": [{ table: "yume_item_photos", column: "image_path" }],
  // かでんノートのできごとの写真(apps/kaden/supabase/schema.sql)。
  "kaden-photos": [{ table: "kaden_event_photos", column: "path" }],
  // お酒ノートのラベルの写真(apps/osake/supabase/schema.sql)。
  "osake-labels": [{ table: "osake_tastings", column: "photo_path" }],
  // たびノートの記録の写真(apps/tabi/supabase/schema.sql)。
  "tabi-photos": [{ table: "tabi_visit_photos", column: "path" }],
};

/** 消す予定に入ってから、この時間が過ぎたものだけを消す。 */
export const MIN_AGE_MS = 60 * 60 * 1000;
/** 1回の実行で読む予定の行の上限(残りは次の実行で)。 */
export const MAX_ROWS_PER_RUN = 500;
/** Storage の削除・行の確認は、1回あたりこの件数まで(1回の要求が大きくなりすぎないように。退会の PHOTO_BATCH と同じ)。 */
export const STORAGE_BATCH = 100;
/** この回数失敗したものは、自動では試さない。 */
export const MAX_ATTEMPTS = 10;

export interface CleanupQueueRow {
  id: string;
  bucket: string;
  path: string;
  attempts: number;
}

export interface StorageCleanupStore {
  /** 登録が before 以前で、失敗が maxAttempts 回未満の予定を、失敗の少ない順・古い順に limit 件まで。 */
  due(options: { before: string; maxAttempts: number; limit: number }): Promise<CleanupQueueRow[]>;
  /** paths のうち、table.column にまだ使われているもの。 */
  referencedPaths(table: string, column: string, paths: string[]): Promise<string[]>;
  /** Storage のファイルを消す(もう無いファイルは、消えたものとして扱う)。失敗したら例外。 */
  removeObjects(bucket: string, paths: string[]): Promise<void>;
  /** 予定から外す。 */
  dequeue(ids: string[]): Promise<void>;
  /** 失敗の回数を1つ増やす(rows の attempts は増やす前の値)。 */
  markFailed(rows: CleanupQueueRow[]): Promise<void>;
}

export interface StorageCleanupSummary {
  /** 読んだ予定の数。 */
  checked: number;
  /** ファイルを消して、予定から外した数。 */
  removed: number;
  /** 同じパスの行がまた作られていたので、ファイルは消さずに予定から外した数。 */
  inUse: number;
  /** 失敗して残した数(次の実行で、後回しにして試す)。 */
  failed: number;
  /** 知らないバケット(STORAGE_REFERENCES に無い)なので、消さずに残した数(失敗として数える)。 */
  unknownBucket: number;
}

export interface StorageCleanupResult {
  status: number;
  body: StorageCleanupSummary | string;
}

function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function markFailed(store: StorageCleanupStore, rows: CleanupQueueRow[], bucket: string): Promise<void> {
  try {
    await store.markFailed(rows);
  } catch (error) {
    // 回数を増やせなくても、行は残るので次の実行で試す。
    console.error(`cleanup-storage: ${bucket} の失敗の記録に失敗しました`, error instanceof Error ? error.name : typeof error);
  }
}

export async function runStorageCleanup(store: StorageCleanupStore, now: Date): Promise<StorageCleanupResult> {
  let rows: CleanupQueueRow[];
  try {
    rows = await store.due({
      before: new Date(now.getTime() - MIN_AGE_MS).toISOString(),
      maxAttempts: MAX_ATTEMPTS,
      limit: MAX_ROWS_PER_RUN,
    });
  } catch (error) {
    console.error("cleanup-storage: 消す予定の取得に失敗しました", error instanceof Error ? error.name : typeof error);
    return { status: 500, body: "failed to load storage_cleanup_queue" };
  }

  const summary: StorageCleanupSummary = { checked: rows.length, removed: 0, inUse: 0, failed: 0, unknownBucket: 0 };

  const byBucket = new Map<string, CleanupQueueRow[]>();
  for (const row of rows) {
    const list = byBucket.get(row.bucket);
    if (list) list.push(row);
    else byBucket.set(row.bucket, [row]);
  }

  for (const [bucket, bucketRows] of byBucket) {
    const references = STORAGE_REFERENCES[bucket];
    if (!references) {
      // どの行が使うかを確かめられないので、消さない。失敗として数え、いずれ自動では試さなくなる。
      console.error(`cleanup-storage: 知らないバケットです(${bucketRows.length}件)`);
      summary.unknownBucket += bucketRows.length;
      await markFailed(store, bucketRows, "unknown");
      continue;
    }

    for (const chunk of chunks(bucketRows, STORAGE_BATCH)) {
      let step = "check";
      try {
        const paths = [...new Set(chunk.map((row) => row.path))];
        const used = new Set<string>();
        for (const { table, column } of references) {
          for (const path of await store.referencedPaths(table, column, paths)) used.add(path);
        }
        const inUse = chunk.filter((row) => used.has(row.path));
        const free = chunk.filter((row) => !used.has(row.path));
        if (free.length > 0) {
          step = "remove";
          await store.removeObjects(bucket, [...new Set(free.map((row) => row.path))]);
        }
        step = "dequeue";
        await store.dequeue(chunk.map((row) => row.id));
        summary.removed += free.length;
        summary.inUse += inUse.length;
      } catch (error) {
        console.error(`cleanup-storage: ${bucket} の ${step} に失敗しました(${chunk.length}件)`, error instanceof Error ? error.name : typeof error);
        summary.failed += chunk.length;
        await markFailed(store, chunk, bucket);
      }
    }
  }

  return { status: 200, body: summary };
}
