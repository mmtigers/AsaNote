// 退会(アカウントとデータの削除。#290)。画面(あさノート・よるノートの「共有」→「退会」)から、
// ログイン中の人の JWT(Authorization: Bearer)で呼ぶ。本人のアカウントだけを消す(ほかの人は指定できない)。
// body: { confirm: "退会する" }(誤って呼ばれても消さないよう、画面で入力した確認の文言をサーバーでも確かめる)。
//
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY は Supabase が自動で注入する。追加の secrets は要らない。
// デプロイは手動(apps/asa/docs/push-notifications-setup.md の「退会」)。
//
// 処理の本体は _shared/deleteAccountHandler.ts(テストあり)。ここは環境変数・認証と、本物のクライアントの組み立てだけ。
// ログに個人の情報(ID・メールアドレス)を出さない。
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { type DeleteAccountStore, runDeleteAccount } from "../_shared/deleteAccountHandler.ts";

const PHOTO_BUCKET = "evening-photos";
// かざるノートの作品の写真(apps/sakuhin/supabase/schema.sql)。
const SAKUHIN_BUCKET = "sakuhin-works";
// ごはんノートのスクショ・記録の写真(apps/gohan/supabase/schema.sql)。
const GOHAN_BUCKET = "gohan-photos";
// ゆめノートのゆめの写真(apps/yume/supabase/schema.sql)。
const YUME_BUCKET = "yume-photos";
// かでんノートのできごとの写真(apps/kaden/supabase/schema.sql。#484)。
const KADEN_BUCKET = "kaden-photos";
// お酒ノートのラベルの写真(apps/osake/supabase/schema.sql)。
const OSAKE_BUCKET = "osake-labels";
// たびノートの記録の写真(apps/tabi/supabase/schema.sql)。
const TABI_BUCKET = "tabi-photos";
// 子どもの顔写真(supabase/schema.sql)。
const AVATAR_BUCKET = "child-avatars";
// かざるノートの表がまだ無い DB(公開前)のエラー。PostgREST は表を見つけられないと PGRST205 を返す。
const isMissingTable = (error: { code?: string }) => error.code === "PGRST205" || error.code === "42P01";

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "content-type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("delete-account: 必要な環境変数が未設定です");
    return json({ error: "not_configured" }, 500);
  }
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // ログイン中の本人だけ。消すのは、トークンから分かる本人のアカウント(body の値では選ばない)。
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = token ? await db.auth.getUser(token) : { data: null, error: true };
  const userId = auth?.user?.id;
  if (authError || !userId) return json({ error: "unauthorized" }, 401);

  let body: { confirm?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const store: DeleteAccountStore = {
    photoPaths: async (id) => {
      const { data, error } = await db.from("evening_photos").select("storage_path").eq("user_id", id);
      if (error) throw error;
      return (data ?? []).map((row) => String(row.storage_path)).filter(Boolean);
    },
    removePhotos: async (paths) => {
      const { error } = await db.storage.from(PHOTO_BUCKET).remove(paths);
      if (error) throw error;
    },
    handoverFamilyRecords: async (id) => {
      for (const app of ["osake", "eiga", "tabi"]) {
        const { error } = await db.rpc(`${app}_handover_on_account_delete`, { p_user: id });
        // PGRST202 / 42883: 関数がまだ無い(公開前、または schema の反映前)。
        if (error && error.code !== "PGRST202" && error.code !== "42883") throw error;
      }
    },
    leaveGroup: async (id) => {
      const { error } = await db.from("group_members").delete().eq("user_id", id);
      if (error) throw error;
    },
    sakuhinPhotoPaths: async (id) => {
      // 子どもの所有は leaveGroup の後に確定する(家族へ引き継がれた子どもは、ここで外れる)。
      const { data, error } = await db
        .from("sakuhin_works")
        .select("image_path, thumb_path, children!inner(created_by)")
        .eq("children.created_by", id);
      if (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
      const work = (data ?? []).flatMap((row) => [String(row.image_path), String(row.thumb_path)]);
      // 作品に添えた補足写真(sakuhin_work_photos)。
      const { data: extra, error: extraError } = await db
        .from("sakuhin_work_photos")
        .select("image_path, sakuhin_works!inner(children!inner(created_by))")
        .eq("sakuhin_works.children.created_by", id);
      if (extraError) {
        if (isMissingTable(extraError)) return work.filter(Boolean);
        throw extraError;
      }
      return [...work, ...(extra ?? []).map((row) => String(row.image_path))].filter(Boolean);
    },
    removeSakuhinPhotos: async (paths) => {
      const { error } = await db.storage.from(SAKUHIN_BUCKET).remove(paths);
      if (error) throw error;
    },
    childAvatarPaths: async (id) => {
      const { data, error } = await db.from("children").select("avatar_path").eq("created_by", id).not("avatar_path", "is", null);
      if (error) {
        // avatar_path の列がまだ無い DB(スキーマの反映前)では、消すものが無い。
        if (error.code === "42703") return [];
        throw error;
      }
      return (data ?? []).map((row) => String(row.avatar_path)).filter(Boolean);
    },
    removeChildAvatars: async (paths) => {
      const { error } = await db.storage.from(AVATAR_BUCKET).remove(paths);
      if (error) throw error;
    },
    gohanPhotoPaths: async (id) => {
      // レシピの所有は leaveGroup の後に確定する(家族へ移ったレシピは、ここで外れる)。誰が足した写真かは問わない。
      const { data: shots, error: shotsError } = await db
        .from("gohan_shots")
        .select("image_path, gohan_recipes!inner(created_by)")
        .eq("gohan_recipes.created_by", id);
      if (shotsError) {
        if (isMissingTable(shotsError)) return [];
        throw shotsError;
      }
      const { data: logs, error: logsError } = await db
        .from("gohan_logs")
        .select("photo_path, gohan_recipes!inner(created_by)")
        .eq("gohan_recipes.created_by", id)
        .not("photo_path", "is", null);
      if (logsError) throw logsError;
      return [...(shots ?? []).map((row) => String(row.image_path)), ...(logs ?? []).map((row) => String(row.photo_path))].filter(Boolean);
    },
    removeGohanPhotos: async (paths) => {
      const { error } = await db.storage.from(GOHAN_BUCKET).remove(paths);
      if (error) throw error;
    },
    yumePhotoPaths: async (id) => {
      // ゆめの所有は leaveGroup の後に確定する(家族へ引き継がれたゆめは、ここで外れる)。誰が足した写真かは問わない(感想の写真も含む)。
      const { data, error } = await db
        .from("yume_item_photos")
        .select("image_path, yume_items!inner(created_by)")
        .eq("yume_items.created_by", id);
      if (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
      return (data ?? []).map((row) => String(row.image_path)).filter(Boolean);
    },
    removeYumePhotos: async (paths) => {
      const { error } = await db.storage.from(YUME_BUCKET).remove(paths);
      if (error) throw error;
    },
    kadenPhotoPaths: async (id) => {
      // 家の所有は leaveGroup の後に確定する(家族へ移った家は、ここで外れる)。誰が足した写真かは問わない。
      const { data, error } = await db
        .from("kaden_event_photos")
        .select("path, kaden_homes!inner(created_by)")
        .eq("kaden_homes.created_by", id);
      if (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
      return (data ?? []).map((row) => String(row.path)).filter(Boolean);
    },
    removeKadenPhotos: async (paths) => {
      const { error } = await db.storage.from(KADEN_BUCKET).remove(paths);
      if (error) throw error;
    },
    osakePhotoPaths: async (id) => {
      const { data, error } = await db.from("osake_tastings").select("photo_path").eq("created_by", id).not("photo_path", "is", null);
      if (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
      return (data ?? []).map((row) => String(row.photo_path)).filter(Boolean);
    },
    removeOsakePhotos: async (paths) => {
      const { error } = await db.storage.from(OSAKE_BUCKET).remove(paths);
      if (error) throw error;
    },
    tabiPhotoPaths: async (id) => {
      const { data, error } = await db.from("tabi_visit_photos").select("path").eq("created_by", id);
      if (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
      return (data ?? []).map((row) => String(row.path)).filter(Boolean);
    },
    removeTabiPhotos: async (paths) => {
      const { error } = await db.storage.from(TABI_BUCKET).remove(paths);
      if (error) throw error;
    },
    deleteUser: async (id) => {
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) throw error;
    },
  };

  const result = await runDeleteAccount(store, userId, body.confirm);
  if (result.ok) return json(result);
  return json(result, result.code === "bad_request" ? 400 : 500);
});
