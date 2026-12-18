// 別のノートを開くときの URL に、ログインの引き継ぎ(sessionHandoff.ts)を付ける。
// 「ほかのノート」のリンクと、まとめてインストールの次のノートへの移動が使う。
import type { NoteAppId } from "./noteApps";
import { buildHandoffUrl, HANDOFF_EXCLUDED } from "./sessionHandoff";
import { getSupabaseClient } from "./supabase/client";

/**
 * ログイン中なら、渡す直前にトークンを更新して、引き継ぎ付きの URL を返す。
 * 引き継げない(未ログイン・対象外のノート・更新に失敗)ときは、元の URL をそのまま返す(開いた先でログインする)。
 */
export async function withSessionHandoff(url: string, target: NoteAppId | null, signedIn: boolean): Promise<string> {
  if (!signedIn || (target !== null && HANDOFF_EXCLUDED.includes(target))) return url;
  try {
    const supabase = getSupabaseClient();
    const refreshed = await supabase.auth.refreshSession();
    const session = refreshed.data.session ?? (await supabase.auth.getSession()).data.session;
    if (session) return buildHandoffUrl(url, session);
  } catch {
    // 引き継げなくても、ノート自体は開く。
  }
  return url;
}
