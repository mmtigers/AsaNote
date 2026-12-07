// ノート間のログインの引き継ぎ。ノートごとにドメインが違い、ログイン情報は共有できないので、
// 「ほかのノート」のリンクを開くとき、URL の # 以降(サーバーには送られない)にトークンを載せて渡す。
// 受け取った側は、すぐに URL から消す。おやノートは別DB・別アカウントなので対象外。
import type { NoteAppId } from "./noteApps";

const PARAM = "handoff";

/** 引き継ぎの対象外のノート(別DB・別アカウント)。 */
export const HANDOFF_EXCLUDED: readonly NoteAppId[] = ["oya"];

export interface HandoffTokens {
  access_token: string;
  refresh_token: string;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** リンク先 URL に、引き継ぎ用のトークンを # で付ける。 */
export function buildHandoffUrl(url: string, tokens: HandoffTokens): string {
  const payload = toBase64Url(
    JSON.stringify({ a: tokens.access_token, r: tokens.refresh_token }),
  );
  return `${url.replace(/#.*$/, "")}#${PARAM}=${payload}`;
}

/** location.hash から引き継ぎのトークンを読む。無い・壊れているときは null。 */
export function parseHandoff(hash: string): HandoffTokens | null {
  const match = new RegExp(`^#${PARAM}=([A-Za-z0-9_-]+)$`).exec(hash);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(match[1] ?? ""));
    if (typeof parsed !== "object" || parsed === null) return null;
    const { a, r } = parsed as { a?: unknown; r?: unknown };
    if (typeof a !== "string" || typeof r !== "string" || !a || !r) return null;
    return { access_token: a, refresh_token: r };
  } catch {
    return null;
  }
}

/** 引き継ぎの # を、履歴を増やさずに URL から消す。 */
export function clearHandoffFromUrl(): void {
  if (!new RegExp(`^#${PARAM}=`).test(window.location.hash)) return;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}
