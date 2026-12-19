// 写真の実体の後片づけ(#492)。消えた写真の行のファイルを、Storage から消す。
//
// pg_cron が定期的にこの Edge Function を呼ぶ(supabase/cron-cleanup-storage.sql。Authorization: Bearer <anon key> は
// Supabase の入口の JWT 検証を通すため。呼び出し元の確認は、send-reminders と同じ合言葉 x-cron-secret で行う)。
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY は Supabase が自動で注入する。合言葉 CRON_SECRET(16文字以上)は
// send-reminders と同じもの(`supabase secrets set` は関数をまたいで共通)。手順は docs/storage-cleanup.md。
//
// 処理の本体は _shared/storageCleanupHandler.ts(テストあり)。ここは環境変数・合言葉の確認と、本物のクライアントの組み立てだけ。
// ログに個人の情報(パス。利用者の id を含む)は出さない。
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { isAuthorizedSecret } from "../_shared/pushCommon.ts";
import { type CleanupQueueRow, runStorageCleanup, type StorageCleanupStore } from "../_shared/storageCleanupHandler.ts";

const QUEUE_TABLE = "storage_cleanup_queue";

const json = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: typeof body === "string" ? undefined : { "content-type": "application/json" },
  });

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response("必要な環境変数が未設定です。docs/storage-cleanup.md を参照してください。", { status: 500 });
  }

  // 呼び出せるのは pg_cron だけ(send-reminders と同じ合言葉)。
  if (!Deno.env.get("CRON_SECRET")) {
    return new Response("CRON_SECRET が未設定です。docs/storage-cleanup.md を参照してください。", { status: 500 });
  }
  if (!isAuthorizedSecret(req.headers.get("x-cron-secret"), Deno.env.get("CRON_SECRET"))) {
    return new Response("unauthorized", { status: 401 });
  }

  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const store: StorageCleanupStore = {
    due: async ({ before, maxAttempts, limit }) => {
      const { data, error } = await db
        .from(QUEUE_TABLE)
        .select("id, bucket, path, attempts")
        .lte("created_at", before)
        .lt("attempts", maxAttempts)
        .order("attempts", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(limit);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: String(row.id),
        bucket: String(row.bucket),
        path: String(row.path),
        attempts: Number(row.attempts),
      }));
    },
    referencedPaths: async (table, column, paths) => {
      const { data, error } = await db.from(table).select(column).in(column, paths);
      if (error) throw error;
      return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => String(row[column]));
    },
    removeObjects: async (bucket, paths) => {
      const { error } = await db.storage.from(bucket).remove(paths);
      if (error) throw error;
    },
    dequeue: async (ids) => {
      const { error } = await db.from(QUEUE_TABLE).delete().in("id", ids);
      if (error) throw error;
    },
    markFailed: async (rows) => {
      // 失敗の回数ごとにまとめて、1つ増やす。
      const byAttempts = new Map<number, CleanupQueueRow[]>();
      for (const row of rows) byAttempts.set(row.attempts, [...(byAttempts.get(row.attempts) ?? []), row]);
      for (const [attempts, list] of byAttempts) {
        const { error } = await db
          .from(QUEUE_TABLE)
          .update({ attempts: attempts + 1 })
          .in("id", list.map((row) => row.id));
        if (error) throw error;
      }
    },
  };

  const result = await runStorageCleanup(store, new Date());
  return json(result.body, result.status);
});
