import { describe, expect, it } from "vitest";
import { clearPlace, draftForPlace, draftFromWanted, newDraft, validateDraft, validateWant, withPlace } from "./record";
import { place } from "./testData";

const today = "2026-12-12";
const ok = { ...newDraft(today), name: "姫路城", pref: "28", rating: 1 as const };

describe("validateDraft", () => {
  it("そろっていれば通る", () => expect(validateDraft(ok, today)).toBeNull());
  it("名前・都道府県・評価は必須", () => {
    expect(validateDraft({ ...ok, name: "  " }, today)).toMatch(/名前/);
    expect(validateDraft({ ...ok, pref: null }, today)).toMatch(/都道府県/);
    expect(validateDraft({ ...ok, rating: null }, today)).toMatch(/どうだった/);
  });
  it("海外は都道府県なしで通る", () => expect(validateDraft({ ...ok, country: "US", pref: null }, today)).toBeNull());
  it("未来の日付・長すぎる名前とひとことは通らない", () => {
    expect(validateDraft({ ...ok, visitedOn: "2026-12-13" }, today)).toMatch(/未来/);
    expect(validateDraft({ ...ok, name: "あ".repeat(81) }, today)).toMatch(/80/);
    expect(validateDraft({ ...ok, memo: "あ".repeat(501) }, today)).toMatch(/500/);
  });
});

describe("始まりの形", () => {
  const p = place({ id: "p1", name: "松江城", pref: "32", city: "松江市", shared: true, wanted: true });
  it("登録済みの場所に足す: 場所の項目を引き継ぐ", () => {
    expect(draftForPlace(p, today)).toMatchObject({ placeId: "p1", name: "松江城", pref: "32", city: "松江市", shared: true });
  });
  it("行きたいから: 行きたいの場所を渡し、共有を引き継ぐ", () => {
    expect(draftFromWanted(p, today)).toMatchObject({ placeId: null, wantedId: "p1", shared: true });
  });
});

describe("validateWant", () => {
  it("名前と都道府県が要る。理由は200文字まで", () => {
    expect(validateWant({ name: "x", country: "JP", pref: "01", note: "" })).toBeNull();
    expect(validateWant({ name: "", country: "JP", pref: "01", note: "" })).toMatch(/名前/);
    expect(validateWant({ name: "x", country: "JP", pref: null, note: "" })).toMatch(/都道府県/);
    expect(validateWant({ name: "x", country: "JP", pref: "01", note: "あ".repeat(201) })).toMatch(/200/);
  });
});

describe("場所の検索(Google)の場所ID", () => {
  it("新しい下書きは null。登録済みの場所に足すときは、その場所のIDを引き継ぐ", () => {
    expect(newDraft(today).gPlaceId).toBeNull();
    const place = { id: "p1", name: "姫路城", gPlaceId: "g1", country: "JP", pref: "28", city: "姫路市", shared: false } as unknown as Parameters<typeof draftForPlace>[0];
    expect(draftForPlace(place, today).gPlaceId).toBe("g1");
  });
});

describe("登録済みの場所への切り替えと戻し(#615)", () => {
  const typed = { ...newDraft(today), name: "きよみず", visitedOn: "2026-12-01", withWhom: ["family" as const], childIds: ["c1"], memo: "紅葉", rating: 1 as const };
  const known = place({ id: "p9", name: "清水寺", gPlaceId: "g9", pref: "26", city: "京都市", shared: true });
  it("登録済みに切り替えても、行った日・誰と・ひとこと・評価は残る", () => {
    const d = withPlace(typed, known);
    expect(d).toMatchObject({ placeId: "p9", name: "清水寺", gPlaceId: "g9", pref: "26", city: "京都市", shared: true });
    expect(d).toMatchObject({ visitedOn: "2026-12-01", withWhom: ["family"], childIds: ["c1"], memo: "紅葉", rating: 1 });
  });
  it("別の場所にすると、場所の項目だけが空に戻る", () => {
    const d = clearPlace(withPlace(typed, known));
    expect(d).toMatchObject({ placeId: null, wantedId: null, name: "", gPlaceId: null, country: "JP", pref: null, city: null, shared: false });
    expect(d).toMatchObject({ visitedOn: "2026-12-01", withWhom: ["family"], childIds: ["c1"], memo: "紅葉", rating: 1 });
  });
});
