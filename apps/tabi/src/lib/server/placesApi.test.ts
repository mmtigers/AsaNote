import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowRequest, handleAutocomplete, handleDetails, resetRateLimitForTest, type PlacesDeps } from "./placesApi";

const TOKEN = "a".repeat(40);
const SESSION = "11111111-2222-3333-4444-555555555555";
const okUser = () => new Response(JSON.stringify({ id: "u1" }), { status: 200 });

function deps(over: Partial<PlacesDeps> & { google?: () => Response } = {}): { d: PlacesDeps; calls: { url: string; init?: RequestInit }[] } {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.includes("/auth/v1/user")) return okUser();
    return over.google ? over.google() : new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return {
    calls,
    d: { fetch: f, env: { googleKey: "KEY", supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "anon" }, now: () => 1_000_000, ...over },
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

  it("IDの形が変なら 400。中身が読めなければ 404", async () => {
    const { d } = deps();
    expect((await handleDetails(req({ placeId: "../x", sessionToken: SESSION }), d)).status).toBe(400);
    expect((await handleDetails(req({ placeId: "ChIJabcdefghij", sessionToken: SESSION }), d)).status).toBe(404);
  });
});
