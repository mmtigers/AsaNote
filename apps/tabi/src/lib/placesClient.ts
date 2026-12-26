import { getSupabaseClient } from "@note/core/platform/supabase/client";

// 場所の検索の API(/api/places/*)を、ログイン中の人のトークンで呼ぶ。名前の検索と、現在地からの検索で使う。

/** 検索が使えなかった理由(#618)。busy: 混み合っている(429)、offline: 通信できない、signedOut: ログインが切れている、unavailable: それ以外。 */
export type SearchFailure = "busy" | "offline" | "signedOut" | "unavailable";
type Post<T> = { ok: true; body: T } | { ok: false; reason: SearchFailure };

async function accessToken(): Promise<string | null> {
  const { data } = await getSupabaseClient().auth.getSession();
  return data.session?.access_token ?? null;
}

export async function postPlaces<T>(path: string, body: unknown): Promise<Post<T>> {
  let token: string | null;
  try {
    token = await accessToken();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!token) return { ok: false, reason: "signedOut" };
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch {
    // fetch が投げるのは、通信できないとき(オフライン・回線が切れた)
    return { ok: false, reason: "offline" };
  }
  if (res.status === 429) return { ok: false, reason: "busy" };
  if (res.status === 401) return { ok: false, reason: "signedOut" };
  if (!res.ok) return { ok: false, reason: "unavailable" };
  try {
    return { ok: true, body: (await res.json()) as T };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
