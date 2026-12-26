import { parseNearbyPlaces, parsePlaceDetails, parseSuggestions } from "@note/core/map/googlePlaces";

// 場所の検索(Google の Places API(New))を、サーバー側から呼ぶ(docs/SPEC.md §9.3)。
// API キーは環境変数 GOOGLE_PLACES_API_KEY(サーバーだけ)。端末には出さない。ログインしている人だけが呼べ、回数にも上限を付ける。
// 使えないとき(キーが無い・上限・通信できない)は、画面が手入力に切り替わる。

export interface PlacesDeps {
  fetch: typeof fetch;
  env: { googleKey?: string; supabaseUrl?: string; supabaseAnonKey?: string };
  now: () => number;
}

export const defaultDeps = (): PlacesDeps => ({
  fetch: (...a) => fetch(...a),
  env: {
    googleKey: process.env.GOOGLE_PLACES_API_KEY,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
  now: () => Date.now(),
});

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// ---- 回数の上限(1人1分60回) ----
// 数えるのは共有の DB(tabi_take_places_api_quota。apps/tabi/supabase/schema.sql)。サーバーの実体が複数あっても、同じ数を数える。
// 下のメモリでの数え方は、DB へ問い合わせる前の手前の歯止めで、DB に問い合わせられないとき(通信の失敗など)だけ、これに頼る。
// 最後の歯止めは、Google 側のキーの割り当てと予算のアラート(docs/SPEC.md §9.3)。
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
const MAX_TRACKED_USERS = 5000;
const hits = new Map<string, number[]>();

export function allowRequest(userId: string, now: number): boolean {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > MAX_TRACKED_USERS) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  return true;
}

export function resetRateLimitForTest() {
  hits.clear();
}

/**
 * 共有の DB で、ログイン中の人の回数を1つ数える(本人のトークンで呼ぶので、数えるのは本人の分だけ)。
 * true: 使ってよい / false: 上限 / null: 確かめられなかった(通信の失敗・関数がまだ無いなど)。
 */
export async function takeSharedQuota(token: string, deps: PlacesDeps): Promise<boolean | null> {
  const { supabaseUrl, supabaseAnonKey } = deps.env;
  if (!supabaseUrl || !supabaseAnonKey) return null;
  try {
    const res = await deps.fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/tabi_take_places_api_quota`, {
      method: "POST",
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return typeof body === "boolean" ? body : null;
  } catch {
    return null;
  }
}

const BEARER_RE = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/;

/** Authorization: Bearer <Supabase のアクセストークン> を、Supabase の認証に問い合わせて、ログイン中の人の id を返す。 */
export async function authenticate(req: Request, deps: PlacesDeps): Promise<string | null> {
  const { supabaseUrl, supabaseAnonKey } = deps.env;
  const m = BEARER_RE.exec(req.headers.get("authorization") ?? "");
  if (!m || !supabaseUrl || !supabaseAnonKey) return null;
  try {
    const res = await deps.fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${m[1]}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const id = typeof body === "object" && body !== null ? (body as { id?: unknown }).id : null;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;
const PLACE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const MAX_INPUT = 100;

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b: unknown = await req.json();
    return typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 共通の前処理: キー・ログイン・回数。通れば null、だめなら返す Response。 */
async function gate(req: Request, deps: PlacesDeps): Promise<Response | null> {
  if (!deps.env.googleKey) return json({ error: "unavailable" }, 503);
  const user = await authenticate(req, deps);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!allowRequest(user, deps.now())) return json({ error: "rate_limited" }, 429);
  // authenticate を通ったので、トークンはある。
  const token = BEARER_RE.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token || (await takeSharedQuota(token, deps)) === false) return json({ error: "rate_limited" }, 429);
  return null;
}

/** POST { input, sessionToken } → { suggestions: [{ placeId, name, detail }] } */
export async function handleAutocomplete(req: Request, deps: PlacesDeps = defaultDeps()): Promise<Response> {
  const denied = await gate(req, deps);
  if (denied) return denied;
  const body = await readBody(req);
  const input = typeof body?.input === "string" ? body.input.trim() : "";
  const sessionToken = body?.sessionToken;
  if (!input || input.length > MAX_INPUT || typeof sessionToken !== "string" || !SESSION_RE.test(sessionToken)) return json({ error: "bad_request" }, 400);
  try {
    const res = await deps.fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": deps.env.googleKey!,
        // 候補に必要な項目だけを頼む(料金と保存の範囲を小さく保つ)。
        "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat",
      },
      body: JSON.stringify({ input, sessionToken, languageCode: "ja", regionCode: "JP" }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return json({ error: "upstream" }, 502);
    return json({ suggestions: parseSuggestions(await res.json()) });
  } catch {
    return json({ error: "upstream" }, 502);
  }
}

/** POST { placeId, sessionToken } → { place: { placeId, name, country, pref, city } } */
export async function handleDetails(req: Request, deps: PlacesDeps = defaultDeps()): Promise<Response> {
  const denied = await gate(req, deps);
  if (denied) return denied;
  const body = await readBody(req);
  const placeId = body?.placeId;
  const sessionToken = body?.sessionToken;
  if (typeof placeId !== "string" || !PLACE_ID_RE.test(placeId) || typeof sessionToken !== "string" || !SESSION_RE.test(sessionToken)) return json({ error: "bad_request" }, 400);
  try {
    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=ja&sessionToken=${encodeURIComponent(sessionToken)}`;
    const res = await deps.fetch(url, {
      headers: {
        "X-Goog-Api-Key": deps.env.googleKey!,
        // 都道府県・市区町村・国を取り出すための最小限の項目だけ(緯度経度などは頼まない)。
        "X-Goog-FieldMask": "id,displayName,addressComponents",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return json({ error: "upstream" }, 502);
    const place = parsePlaceDetails(await res.json());
    return place ? json({ place }) : json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "upstream" }, 502);
  }
}

// ---- 現在地の周辺の場所(記録の「現在地から探す」) ----
const NEARBY_RADIUS_M = 1000;
const NEARBY_MAX = 10;
// 旅の行き先になる種類だけを頼む(飲食店・お店は含めない)。Google の「Table A」にある名前で、1回に50個まで。
const NEARBY_TYPES = [
  "tourist_attraction", "cultural_landmark", "historical_landmark", "historical_place", "monument", "castle",
  "buddhist_temple", "shinto_shrine",
  "park", "city_park", "national_park", "state_park", "garden", "botanical_garden", "scenic_spot", "observation_deck", "beach",
  "museum", "art_museum", "history_museum", "art_gallery", "planetarium",
  "aquarium", "zoo", "wildlife_park", "amusement_park", "water_park", "ski_resort",
  "public_bath", "hotel", "japanese_inn", "resort_hotel", "campground",
  "rest_stop",
];

const inRange = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;

/** POST { latitude, longitude } → { places: [{ placeId, name, country, pref, city }] }(近い順)。現在地は保存も記録もしない。 */
export async function handleNearby(req: Request, deps: PlacesDeps = defaultDeps()): Promise<Response> {
  const denied = await gate(req, deps);
  if (denied) return denied;
  const body = await readBody(req);
  const latitude = body?.latitude;
  const longitude = body?.longitude;
  if (!inRange(latitude, 90) || !inRange(longitude, 180)) return json({ error: "bad_request" }, 400);
  try {
    const res = await deps.fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": deps.env.googleKey!,
        // 名前と、都道府県・市区町村・国だけを頼む(緯度経度などは頼まない)。
        "X-Goog-FieldMask": "places.id,places.displayName,places.addressComponents",
      },
      body: JSON.stringify({
        includedTypes: NEARBY_TYPES,
        maxResultCount: NEARBY_MAX,
        rankPreference: "DISTANCE",
        locationRestriction: { circle: { center: { latitude, longitude }, radius: NEARBY_RADIUS_M } },
        languageCode: "ja",
        regionCode: "JP",
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return json({ error: "upstream" }, 502);
    return json({ places: parseNearbyPlaces(await res.json()) });
  } catch {
    return json({ error: "upstream" }, 502);
  }
}
