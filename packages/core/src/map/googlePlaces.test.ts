import { describe, expect, it } from "vitest";
import { parsePlaceDetails, parseSuggestions, prefIdFromGoogleName } from "./googlePlaces";

describe("prefIdFromGoogleName", () => {
  it("都・府・県を外して、47都道府県の番号にする", () => {
    expect(prefIdFromGoogleName("北海道")).toBe("01");
    expect(prefIdFromGoogleName("青森県")).toBe("02");
    expect(prefIdFromGoogleName("東京都")).toBe("13");
    expect(prefIdFromGoogleName("京都府")).toBe("26");
    expect(prefIdFromGoogleName("大阪府")).toBe("27");
    expect(prefIdFromGoogleName("沖縄県")).toBe("47");
  });
  it("合わないもの・空は null", () => {
    expect(prefIdFromGoogleName("California")).toBeNull();
    expect(prefIdFromGoogleName("")).toBeNull();
    expect(prefIdFromGoogleName(undefined)).toBeNull();
  });
});

describe("parseSuggestions", () => {
  it("主な名前と補足を取り出す。IDか名前が無いものは捨てる", () => {
    const json = {
      suggestions: [
        { placePrediction: { placeId: "p1", text: { text: "海老名サービスエリア(上り), 海老名市" }, structuredFormat: { mainText: { text: "海老名サービスエリア(上り)" }, secondaryText: { text: "海老名市, 神奈川県" } } } },
        { placePrediction: { placeId: "p2", text: { text: "どこか" } } },
        { placePrediction: { text: { text: "IDなし" } } },
        { queryPrediction: { text: { text: "検索語" } } },
        "x",
      ],
    };
    expect(parseSuggestions(json)).toEqual([
      { placeId: "p1", name: "海老名サービスエリア(上り)", detail: "海老名市, 神奈川県" },
      { placeId: "p2", name: "どこか", detail: "" },
    ]);
  });
  it("形が違えば空", () => {
    expect(parseSuggestions(null)).toEqual([]);
    expect(parseSuggestions({})).toEqual([]);
    expect(parseSuggestions({ suggestions: "x" })).toEqual([]);
  });
});

describe("parsePlaceDetails", () => {
  const comp = (longText: string, types: string[], shortText = longText) => ({ longText, shortText, types });
  it("日本の場所は、都道府県の番号と市区町村を取り出す", () => {
    const json = {
      id: "p1",
      displayName: { text: "姫路城" },
      addressComponents: [comp("日本", ["country", "political"], "JP"), comp("兵庫県", ["administrative_area_level_1", "political"]), comp("姫路市", ["locality", "political"]), comp("本町", ["sublocality_level_2"])],
    };
    expect(parsePlaceDetails(json)).toEqual({ placeId: "p1", name: "姫路城", country: "JP", pref: "28", city: "姫路市" });
  });
  it("locality が無ければ level 2、それも無ければ区から取る", () => {
    const base = { id: "p", displayName: { text: "x" } };
    const jp = comp("日本", ["country"], "JP");
    expect(parsePlaceDetails({ ...base, addressComponents: [jp, comp("東京都", ["administrative_area_level_1"]), comp("大島郡", ["administrative_area_level_2"])] })?.city).toBe("大島郡");
    expect(parsePlaceDetails({ ...base, addressComponents: [jp, comp("東京都", ["administrative_area_level_1"]), comp("港区", ["sublocality_level_1"])] })?.city).toBe("港区");
  });
  it("日本以外は、国だけ(都道府県・市区町村は入れない)", () => {
    const json = { id: "p2", displayName: { text: "Eiffel Tower" }, addressComponents: [comp("France", ["country"], "FR"), comp("Île-de-France", ["administrative_area_level_1"]), comp("Paris", ["locality"])] };
    expect(parsePlaceDetails(json)).toEqual({ placeId: "p2", name: "Eiffel Tower", country: "FR", pref: null, city: null });
  });
  it("IDか名前か国が無ければ null", () => {
    expect(parsePlaceDetails({ displayName: { text: "x" }, addressComponents: [] })).toBeNull();
    expect(parsePlaceDetails({ id: "p", addressComponents: [] })).toBeNull();
    expect(parsePlaceDetails({ id: "p", displayName: { text: "x" }, addressComponents: [] })).toBeNull();
    expect(parsePlaceDetails(null)).toBeNull();
  });
});
