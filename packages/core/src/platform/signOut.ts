import type { SupabaseClient } from "@supabase/supabase-js";
import { reportHandledError } from "./clientErrors";
import { getSupabaseClient } from "./supabase/client";

/**
 * ログアウトの結果。
 * - ok: true … この端末のセッションは消えた。serverError は、サーバー側でのログイン(リフレッシュトークン)の取り消しに
 *   失敗したときのエラー(通信できないときなど)。端末からはログアウトできているので、画面はそのまま進めてよい。
 * - ok: false … この端末のセッションが残っている(ログインしたまま)。画面に失敗を出し、端末のデータは消さない。
 */
export type SignOutResult = { ok: true; serverError: unknown } | { ok: false; error: unknown };

type AuthClient = Pick<SupabaseClient, "auth">;

// この端末のセッションが消えたか。確かめられないときは「残っている」とみなす(ログインしたまま進めないため)。
async function deviceSessionIsGone(client: AuthClient): Promise<boolean> {
  try {
    const { data, error } = await client.auth.getSession();
    return !error && !data.session;
  } catch {
    return false;
  }
}

/**
 * この端末(このノート)からログアウトする(#486)。ログアウトは、すべてのノートでここを通す。
 *
 * scope は local にする。既定の global は、同じ人のほかの端末・ほかのノートのログインもすべて切るうえ、
 * 通信できないと端末のセッションを残したまま error を返す(ログインしたまま端末のデータだけが消えていた)。
 * local は、通信の前に端末のセッションを消す(@supabase/auth-js 2.120 の GoTrueClient._signOut)ので、
 * 通信できなくても、この端末からは必ずログアウトできる。サーバー側の取り消しに失敗したときは error が返るが、
 * そのときも端末のセッションが消えていれば成功として扱う(serverError に入れて返す)。
 */
export async function signOutThisDevice(client: AuthClient = getSupabaseClient()): Promise<SignOutResult> {
  let error: unknown = null;
  try {
    ({ error } = await client.auth.signOut({ scope: "local" }));
  } catch (thrown) {
    error = thrown;
  }
  if (!error) return { ok: true, serverError: null };

  const gone = await deviceSessionIsGone(client);
  console.error(error);
  reportHandledError("auth/sign-out", error, { deviceSignedOut: gone });
  return gone ? { ok: true, serverError: error } : { ok: false, error };
}
