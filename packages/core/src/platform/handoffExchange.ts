// ノート間のログインの引き継ぎ(#489・docs/session-handoff-design.md の (A))で、Edge Function(session-handoff)と話す部分。
// - 開く側: createHandoffCode で、1回だけ使えるコードを作ってもらう(本人の access token は supabase-js が付ける)。
// - 開いた先: exchangeHandoffCode で、コードを token_hash に交換し、verifyOtp で**自分の新しいセッション**を作る。
// どちらも、失敗したら null を返す(開いた先はログイン画面になる。今の「引き継げないとき」と同じ)。
import type { Session, SupabaseClient } from "@supabase/supabase-js";

const FUNCTION_NAME = "session-handoff";

/** 開く側: 引き継ぎのコードを作る。ログインしていない・失敗したときは null。 */
export async function createHandoffCode(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body: { action: "create" } });
    if (error) return null;
    const code = (data as { code?: unknown } | null)?.code;
    return typeof code === "string" && code ? code : null;
  } catch {
    return null;
  }
}

/** 開いた先: コードを交換して、新しいセッションでログインする。できなければ null。 */
export async function exchangeHandoffCode(supabase: SupabaseClient, code: string): Promise<Session | null> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body: { action: "exchange", code } });
    if (error) return null;
    const { tokenHash, type } = (data ?? {}) as { tokenHash?: unknown; type?: unknown };
    if (typeof tokenHash !== "string" || !tokenHash) return null;
    if (type !== "magiclink" && type !== "email") return null;
    const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (result.error) return null;
    return result.data.session ?? null;
  } catch {
    return null;
  }
}
