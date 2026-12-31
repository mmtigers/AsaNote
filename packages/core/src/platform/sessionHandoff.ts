// ノート間のログインの引き継ぎ。ノートごとにドメインが違い、ログイン情報は共有できないので、
// 「ほかのノート」のリンクを開くとき、URL の # 以降(サーバーには送られない)に引き継ぎの情報を載せて渡す。
// 受け取った側は、すぐに URL から消す。おやノートは別DB・別アカウントなので対象外。
//
// 形は `#handoff-code=<コード>`(#489・docs/session-handoff-design.md): Edge Function(session-handoff)が作る、
// 1回だけ使える短い期限のコード。受け取った側がコードを交換して、**自分の新しいセッション**を作る(handoffExchange.ts)。
// 古い形(`#handoff=<token>`。access token と refresh token そのもの)は、受け取りをやめた(#694)。
// 古いリンクで開かれても token を URL に残さないよう、clearHandoffFromUrl は古い形も消す。
import type { NoteAppId } from "./noteApps";

/** 古い形の名前。受け取りはしない。URL から消すためだけに使う(#694)。 */
const LEGACY_PARAM = "handoff";
const CODE_PARAM = "handoff-code";

/** 引き継ぎの対象外のノート(別DB・別アカウント)。 */
export const HANDOFF_EXCLUDED: readonly NoteAppId[] = ["oya"];

/** リンク先 URL に、引き継ぎのコードを # で付ける。 */
export function buildHandoffCodeUrl(url: string, code: string): string {
  return `${url.replace(/#.*$/, "")}#${CODE_PARAM}=${code}`;
}

/** location.hash から引き継ぎのコードを読む。無い・壊れているときは null。 */
export function parseHandoffCode(hash: string): string | null {
  const match = new RegExp(`^#${CODE_PARAM}=([A-Za-z0-9_-]{32,128})$`).exec(hash);
  return match?.[1] ?? null;
}

/** 引き継ぎの #(どちらの形も)を、履歴を増やさずに URL から消す。 */
export function clearHandoffFromUrl(): void {
  if (!new RegExp(`^#(${LEGACY_PARAM}|${CODE_PARAM})=`).test(window.location.hash)) return;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}
