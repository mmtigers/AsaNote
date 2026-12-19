// ノート間のログインの引き継ぎ(#489・docs/session-handoff-design.md の (A))。
// 「ほかのノート」を開くとき、開く側が1回だけ使えるコードを作り(action: "create")、開いた先がそれを自分の新しい
// セッション用の token_hash に交換する(action: "exchange")。URL に token を載せて同じセッションを分け合わないので、
// 片方のノートの更新・ログアウトが、もう片方を巻き込まない。
// body: { action: "create" }(Authorization: Bearer <本人の access token>)
//       { action: "exchange", code: "<コード>" }(ログイン前なので Authorization は anon キー)
//
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY は Supabase が自動で注入する。追加の secrets は要らない。
// デプロイは手動(apps/asa/docs/push-notifications-setup.md の「ノート間のログインの引き継ぎ」)。
//
// 処理の本体は _shared/sessionHandoffHandler.ts(テストあり)。ここは環境変数と、本物のクライアントの組み立てだけ。
// ログに個人の情報(コード・メールアドレス・ID)を出さない。
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import {
  type HandoffDeps,
  runCreateHandoff,
  runExchangeHandoff,
  type SessionHandoffStore,
  toVerificationType,
} from "../_shared/sessionHandoffHandler.ts";

const TABLE = "session_handoff_codes";

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "content-type": "application/json" } });

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const deps: HandoffDeps = {
  randomCode: () => toBase64Url(crypto.getRandomValues(new Uint8Array(32))),
  sha256Hex: async (text) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  },
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("session-handoff: 必要な環境変数が未設定です");
    return json({ error: "not_configured" }, 500);
  }
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: { action?: unknown; code?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const store: SessionHandoffStore = {
    userIdFromToken: async (token) => {
      const { data, error } = await db.auth.getUser(token);
      if (error) return null;
      return data.user?.id ?? null;
    },
    countCreatedSince: async (userId, since) => {
      const { count, error } = await db
        .from(TABLE)
        .select("code_hash", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("created_at", since);
      if (error) throw error;
      return count ?? 0;
    },
    insertCode: async ({ codeHash, userId, expiresAt }) => {
      const { error } = await db.from(TABLE).insert({ code_hash: codeHash, user_id: userId, expires_at: expiresAt });
      if (error) throw error;
    },
    deleteExpiredBefore: async (before) => {
      const { error } = await db.from(TABLE).delete().lt("expires_at", before);
      if (error) throw error;
    },
    consumeCode: async (codeHash, now) => {
      // 1つの UPDATE で「未使用・期限内」を確かめて使用済みにする(同時に2回交換されても、成功するのは1回だけ)。
      const { data, error } = await db
        .from(TABLE)
        .update({ used_at: now })
        .eq("code_hash", codeHash)
        .is("used_at", null)
        .gt("expires_at", now)
        .select("user_id");
      if (error) throw error;
      const row = (data ?? [])[0];
      return row ? String(row.user_id) : null;
    },
    emailOf: async (userId) => {
      const { data, error } = await db.auth.admin.getUserById(userId);
      if (error) throw error;
      return data.user?.email ?? null;
    },
    magicLink: async (email) => {
      // メールは送らない(管理用の API は、リンクと token_hash を返すだけ)。
      const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
      if (error) throw error;
      const tokenHash = data.properties?.hashed_token;
      if (!tokenHash) throw new Error("hashed_token が返りませんでした");
      return { tokenHash, type: toVerificationType(data.properties?.verification_type) ?? "magiclink" };
    },
  };

  const now = new Date();
  if (body.action === "create") {
    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
    const result = await runCreateHandoff(store, deps, token, now);
    return json(result.body, result.status);
  }
  if (body.action === "exchange") {
    const result = await runExchangeHandoff(store, deps, body.code, now);
    return json(result.body, result.status);
  }
  return json({ error: "bad_request" }, 400);
});
