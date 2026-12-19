// 別のノートを開くときの URL に、ログインの引き継ぎ(sessionHandoff.ts)を付ける。
// 「ほかのノート」のリンクと、まとめてインストールの次のノートへの移動が使う。
//
// #489: 以前は access token と refresh token そのものを渡していたため、開く側と開いた先が同じセッションを分け合い、
// 片方の更新でもう片方がログアウトされることがあった。今は Edge Function(session-handoff)に1回だけ使えるコードを
// 作ってもらい、それだけを渡す。開いた先は、コードを交換して自分の新しいセッションを作る(auth.tsx)。
import { createHandoffCode } from "./handoffExchange";
import type { NoteAppId } from "./noteApps";
import { buildHandoffCodeUrl, HANDOFF_EXCLUDED } from "./sessionHandoff";
import { getSupabaseClient } from "./supabase/client";

/**
 * ログイン中なら、引き継ぎのコードを付けた URL を返す。
 * 引き継げない(未ログイン・対象外のノート・コードを作れない)ときは、元の URL をそのまま返す(開いた先でログインする)。
 * token そのものは渡さない(同じセッションを分け合うと、片方の更新でもう片方がログアウトされるため)。
 */
export async function withSessionHandoff(url: string, target: NoteAppId | null, signedIn: boolean): Promise<string> {
  if (!signedIn || (target !== null && HANDOFF_EXCLUDED.includes(target))) return url;
  try {
    const code = await createHandoffCode(getSupabaseClient());
    if (code) return buildHandoffCodeUrl(url, code);
  } catch {
    // 引き継げなくても、ノート自体は開く。
  }
  return url;
}
