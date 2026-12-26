import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowRequest, handleAutocomplete, handleDetails, handleNearby, resetRateLimitForTest, type PlacesDeps } from "./placesApi";

const TOKEN = "a".repeat(40);
const SESSION = "11111111-2222-3333-4444-555555555555";
const okUser = () => new Response(JSON.stringify({ id: "u1" }), { status: 200 });

// quota: 共有の DB の回数の関数の返事(既定は「使ってよい」)。
function deps(over: Partial<PlacesDeps> & { google?: () => Response; quota?: () => Response | Promise<Response> } = {}): { d: PlacesDeps; calls: { url: string; init?: RequestInit }[] } {
  const calls: { url: string; init?: RequestInit }[] = [];
  const { google, quota, ...rest } = over;
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.includes("/auth/v1/user")) return okUser();
    if (u.includes("/rest/v1/rpc/")) return quota ? quota() : new Response("true", { status: 200 });
    return google ? google() : new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return {
    calls,
    d: { fetch: f, env: { googleKey: "KEY", supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "anon" }, now: () => 1_000_000, ...rest },
  };
}
const req = (body: unknown, auth: string | null = `Bearer ${TOKEN}`) =>
  new Request("http://localhost/api/places/x", { method: "POST", headers: { ...(auth ? { authorization: auth } : {}), "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => resetRateLimitForTest());

describe("allowRequest", () => {
  it("1分に60回まで。時間がたてば戻る", () => {
    for (let i = 0; i < 60; i++) expect(allowRequest("u", 1000 + i)).toBe(true);
    expect(allowRequest("u", 1100)).toBe(false);
    expect(allowRequest("other", 1100)).toBe(true);
    expect(allowRequest("u", 1000 + 61_000)).toBe(true);
  });
});

describe("handleAutocomplete", () => {
  it("キーが無ければ 503(画面は手入力になる)。Google は呼ばない", async () => {
    const { d, calls } = deps();
    d.env.googleKey = undefined;
    const res = await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d);
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("ログインしていなければ 401(トークン無し・認証が通らない)。Google は呼ばない", async () => {
    const a = deps();
    expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }, null), a.d)).status).toBe(401);
    const b = deps();
    b.d.fetch = vi.fn(async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), b.d)).status).toBe(401);
    expect(a.calls.filter((c) => c.url.includes("googleapis"))).toHaveLength(0);
  });

  it("入力が空・長すぎる・セッションが変なら 400", async () => {
    const { d } = deps();
    for (const body of [{ input: "  ", sessionToken: SESSION }, { input: "あ".repeat(101), sessionToken: SESSION }, { input: "姫路", sessionToken: "x y" }, { input: "姫路" }, {}]) {
      expect((await handleAutocomplete(req(body), d)).status).toBe(400);
    }
  });

  it("候補を返す。頼む項目を絞り、キーはヘッダで送る(返事には出さない)", async () => {
    const google = () =>
      new Response(JSON.stringify({ suggestions: [{ placePrediction: { placeId: "p1", text: { text: "姫路城, 姫路市" }, structuredFormat: { mainText: { text: "姫路城" }, secondaryText: { text: "姫路市, 兵庫県" } } } }] }), { status: 200 });
    const { d, calls } = deps({ google });
    const res = await handleAutocomplete(req({ input: " 姫路 ", sessionToken: SESSION }), d);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ suggestions: [{ placeId: "p1", name: "姫路城", detail: "姫路市, 兵庫県" }] });
    expect(text).not.toContain("KEY");
    const g = calls.find((c) => c.url.includes("places:autocomplete"))!;
    const headers = g.init!.headers as Record<string, string>;
    expect(headers["X-Goog-Api-Key"]).toBe("KEY");
    expect(headers["X-Goog-FieldMask"]).toContain("placePrediction.placeId");
    expect(JSON.parse(String(g.init!.body))).toEqual({ input: "姫路", sessionToken: SESSION, languageCode: "ja", regionCode: "JP" });
  });

  it("Google が失敗したら 502(中身は返さない)", async () => {
    const { d } = deps({ google: () => new Response("secret detail", { status: 403 }) });
    const res = await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret");
  });

  it("回数の上限を超えたら 429", async () => {
    const { d } = deps();
    for (let i = 0; i < 60; i++) await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d);
    expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d)).status).toBe(429);
  });

  it("回数は共有の DB で数える。本人のトークンで、回数の関数を呼ぶ", async () => {
    const { d, calls } = deps();
    expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d)).status).toBe(200);
    const q = calls.find((c) => c.url.includes("/rest/v1/rpc/"))!;
    expect(q.url).toBe("https://x.supabase.co/rest/v1/rpc/tabi_take_places_api_quota");
    expect(q.init!.method).toBe("POST");
    const headers = q.init!.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers.apikey).toBe("anon");
  });

  it("DB が上限と答えたら 429(このサーバーではまだ数えていなくても)。Google は呼ばない", async () => {
    const { d, calls } = deps({ quota: () => new Response("false", { status: 200 }) });
    expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d)).status).toBe(429);
    expect(calls.filter((c) => c.url.includes("googleapis"))).toHaveLength(0);
  });

  it("DB に問い合わせられないときは、このサーバーの中での数え方で続ける", async () => {
    for (const quota of [() => new Response("err", { status: 500 }), () => new Response("{}", { status: 200 }), () => Promise.reject(new Error("network"))]) {
      resetRateLimitForTest();
      const { d } = deps({ quota });
      expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d)).status).toBe(200);
      for (let i = 0; i < 59; i++) await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d);
      expect((await handleAutocomplete(req({ input: "姫路", sessionToken: SESSION }), d)).status).toBe(429);
    }
  });
});

describe("handleDetails", () => {
  it("都道府県・市区町村・国だけを頼み、確定する形で返す", async () => {
    const google = () =>
      new Response(JSON.stringify({ id: "ChIJabcdefghij", displayName: { text: "姫路城" }, addressComponents: [{ longText: "日本", shortText: "JP", types: ["country"] }, { longText: "兵庫県", shortText: "兵庫県", types: ["administrative_area_level_1"] }, { longText: "姫路市", shortText: "姫路市", types: ["locality"] }] }), { status: 200 });
    const { d, calls } = deps({ google });
    const res = await handleDetails(req({ placeId: "ChIJabcdefghij", sessionToken: SESSION }), d);
    expect(await res.json()).toEqual({ place: { placeId: "ChIJabcdefghij", name: "姫路城", country: "JP", pref: "28", city: "姫路市" } });
    const g = calls.find((c) => c.url.includes("/v1/places/"))!;
    expect((g.init!.headers as Record<string, string>)["X-Goog-FieldMask"]).toBe("id,displayName,addressComponents");
    expect(g.url).toContain("sessionToken=");
  });

  it("DB が上限と答えたら 429", async () => {
    const { d } = deps({ quota: () => new Response("false", { status: 200 }) });
    expect((await handleDetails(req({ placeId: "ChIJabcdefghij", sessionToken: SESSION }), d)).status).toBe(429);
  });

  it("IDの形が変なら 400。中身が読めなければ 404", async () => {
    const { d } = deps();
    expect((await handleDetails(req({ placeId: "../x", sessionToken: SESSION }), d)).status).toBe(400);
    expect((await handleDetails(req({ placeId: "ChIJabcdefghij", sessionToken: SESSION }), d)).status).toBe(404);
  });
});

describe("handleNearby", () => {
  const here = { latitude: 34.8394, longitude: 134.6939 };
  const hit = { id: "ChIJabcdefghij", displayName: { text: "姫路城" }, addressComponents: [{ shortText: "JP", types: ["country"] }, { longText: "兵庫県", types: ["administrative_area_level_1"] }, { longText: "姫路市", types: ["locality"] }] };

  it("近い順に1km・10件まで頼み、確定する形で返す。緯度経度は頼まない", async () => {
    const { d, calls } = deps({ google: () => new Response(JSON.stringify({ places: [hit, { id: "x" }] }), { status: 200 }) });
    const res = await handleNearby(req(here), d);
    expect(await res.json()).toEqual({ places: [{ placeId: "ChIJabcdefghij", name: "姫路城", country: "JP", pref: "28", city: "姫路市" }] });
    const g = calls.find((c) => c.url.includes("places:searchNearby"))!;
    expect((g.init!.headers as Record<string, string>)["X-Goog-FieldMask"]).toBe("places.id,places.displayName,places.addressComponents");
    const body = JSON.parse(String(g.init!.body));
    expect(body).toMatchObject({ maxResultCount: 10, rankPreference: "DISTANCE", locationRestriction: { circle: { center: here, radius: 1000 } } });
    expect(body.includedTypes.length).toBeLessThanOrEqual(50);
    expect(body.includedTypes).not.toContain("restaurant");
  });

  it("何も無ければ空。緯度経度が変なら 400。ログインしていなければ 401。Google の失敗は 502", async () => {
    expect(await (await handleNearby(req(here), deps().d)).json()).toEqual({ places: [] });
    for (const body of [{}, { latitude: "34", longitude: 134 }, { latitude: 91, longitude: 0 }, { latitude: 0, longitude: 181 }]) {
      expect((await handleNearby(req(body), deps().d)).status).toBe(400);
    }
    expect((await handleNearby(req(here, null), deps().d)).status).toBe(401);
    expect((await handleNearby(req(here), deps({ google: () => new Response("x", { status: 403 }) }).d)).status).toBe(502);
  });
});
