import { PREF_NAMES } from "./japan";

// Google の Places API(New)の返事を、アプリで使う形にする(データと計算だけ。通信はしない)。
// 保存してよいのは、場所のIDと、利用者が確定した名前・都道府県・市区町村だけ(緯度経度などは取らない)。

export interface PlaceSuggestion {
  placeId: string;
  /** 候補の主な名前(施設名など) */
  name: string;
  /** 候補の補足(住所のあたり) */
  detail: string;
}

export interface PickedPlace {
  placeId: string;
  name: string;
  /** ISO 3166-1 の2文字 */
  country: string;
  /** "01"〜"47"。日本以外・分からないときは null */
  pref: string | null;
  city: string | null;
}

/** 都道府県の名前("東京都"・"京都府"・"北海道"・"青森県")から "01"〜"47"。合わなければ null。 */
export function prefIdFromGoogleName(name: string | null | undefined): string | null {
  const raw = (name ?? "").trim();
  if (!raw) return null;
  const short = raw === "北海道" ? raw : raw.replace(/[都府県]$/, "");
  const i = PREF_NAMES.indexOf(short);
  return i < 0 ? null : String(i + 1).padStart(2, "0");
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** オートコンプリートの返事から候補を取り出す。形が違うものは捨てる。 */
export function parseSuggestions(json: unknown): PlaceSuggestion[] {
  if (!isObj(json) || !Array.isArray(json.suggestions)) return [];
  const out: PlaceSuggestion[] = [];
  for (const s of json.suggestions) {
    const p = isObj(s) && isObj(s.placePrediction) ? s.placePrediction : null;
    if (!p) continue;
    const placeId = str(p.placeId);
    const sf = isObj(p.structuredFormat) ? p.structuredFormat : null;
    const main = sf && isObj(sf.mainText) ? str(sf.mainText.text) : "";
    const second = sf && isObj(sf.secondaryText) ? str(sf.secondaryText.text) : "";
    const full = isObj(p.text) ? str(p.text.text) : "";
    const name = main || full;
    if (!placeId || !name) continue;
    out.push({ placeId, name, detail: main ? second : "" });
  }
  return out;
}

interface AddressComponent {
  longText: string;
  types: string[];
  shortText: string;
}

function components(json: Json): AddressComponent[] {
  if (!Array.isArray(json.addressComponents)) return [];
  const out: AddressComponent[] = [];
  for (const c of json.addressComponents) {
    if (!isObj(c)) continue;
    out.push({
      longText: str(c.longText),
      shortText: str(c.shortText),
      types: Array.isArray(c.types) ? c.types.filter((t): t is string => typeof t === "string") : [],
    });
  }
  return out;
}

/**
 * 場所の詳細の返事(id・displayName・addressComponents だけを頼んだもの)から、確定する形にする。
 * 市区町村は locality(「横浜市」「新宿区」)を優先し、無ければ郡などの level 2、最後に区(sublocality)。
 * 政令指定都市は「市」のまま(区は市に合わせる)。取れなければ null で、利用者が手で直す。
 */
export function parsePlaceDetails(json: unknown): PickedPlace | null {
  if (!isObj(json)) return null;
  const placeId = str(json.id);
  const name = isObj(json.displayName) ? str(json.displayName.text) : "";
  if (!placeId || !name) return null;
  const cs = components(json);
  const of = (type: string) => cs.find((c) => c.types.includes(type));
  const country = (of("country")?.shortText || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return null;
  const pref = country === "JP" ? prefIdFromGoogleName(of("administrative_area_level_1")?.longText) : null;
  const city = country === "JP" ? (of("locality")?.longText || of("administrative_area_level_2")?.longText || of("sublocality_level_1")?.longText || null) : null;
  return { placeId, name, country, pref, city };
}

/** 周辺検索の返事(id・displayName・addressComponents だけを頼んだもの)から、確定する形にする。並びは返事のまま。形が違うものは捨てる。 */
export function parseNearbyPlaces(json: unknown): PickedPlace[] {
  if (!isObj(json) || !Array.isArray(json.places)) return [];
  return json.places.map(parsePlaceDetails).filter((p): p is PickedPlace => p !== null);
}
