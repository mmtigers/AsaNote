// 産地(docs/SPEC.md §4.1)。国・都道府県・産地の候補を、名前と地図の位置(緯度・経度)と一緒に持つ。
// DB には持たない(お酒には、国の数字コード・都道府県の番号・産地の名前だけを入れる)。
import type { Kind } from "./kinds";
import type { Origin } from "./types";

export const JAPAN = "392";
export const SCOTLAND = "sct";

type Country = { id: string; name: string; iso2: string };

/** 選べる国。並びは「ほかの国」を開いたときの順(代表的な10か国は MAIN_COUNTRY_IDS)。 */
export const COUNTRIES: readonly Country[] = [
  { id: JAPAN, name: "日本", iso2: "JP" },
  { id: SCOTLAND, name: "スコットランド", iso2: "GB-SCT" },
  { id: "250", name: "フランス", iso2: "FR" },
  { id: "380", name: "イタリア", iso2: "IT" },
  { id: "724", name: "スペイン", iso2: "ES" },
  { id: "276", name: "ドイツ", iso2: "DE" },
  { id: "620", name: "ポルトガル", iso2: "PT" },
  { id: "826", name: "イギリス", iso2: "GB" },
  { id: "372", name: "アイルランド", iso2: "IE" },
  { id: "840", name: "アメリカ", iso2: "US" },
  { id: "124", name: "カナダ", iso2: "CA" },
  { id: "484", name: "メキシコ", iso2: "MX" },
  { id: "152", name: "チリ", iso2: "CL" },
  { id: "032", name: "アルゼンチン", iso2: "AR" },
  { id: "036", name: "オーストラリア", iso2: "AU" },
  { id: "554", name: "ニュージーランド", iso2: "NZ" },
  { id: "710", name: "南アフリカ", iso2: "ZA" },
  { id: "056", name: "ベルギー", iso2: "BE" },
  { id: "528", name: "オランダ", iso2: "NL" },
  { id: "203", name: "チェコ", iso2: "CZ" },
  { id: "040", name: "オーストリア", iso2: "AT" },
  { id: "348", name: "ハンガリー", iso2: "HU" },
  { id: "300", name: "ギリシャ", iso2: "GR" },
  { id: "268", name: "ジョージア", iso2: "GE" },
  { id: "156", name: "中国", iso2: "CN" },
  { id: "410", name: "韓国", iso2: "KR" },
  { id: "158", name: "台湾", iso2: "TW" },
  { id: "764", name: "タイ", iso2: "TH" },
  { id: "356", name: "インド", iso2: "IN" },
];

/** いつも出しておく代表的な10か国。 */
export const MAIN_COUNTRY_IDS: readonly string[] = [
  JAPAN, "250", "380", "724", "276", "826", "840", "152", "036", "056",
];

/** 「＋ ほかの国」で開く国(代表的な10か国以外)。 */
export const OTHER_COUNTRIES: readonly Country[] = COUNTRIES.filter((c) => !MAIN_COUNTRY_IDS.includes(c.id));

const COUNTRY_BY_ID = new Map(COUNTRIES.map((c) => [c.id, c]));

export function isCountry(id: unknown): id is string {
  return typeof id === "string" && COUNTRY_BY_ID.has(id);
}

export function countryName(id: string | null | undefined): string {
  return (id && COUNTRY_BY_ID.get(id)?.name) || "";
}

/** スコットランドの旗の絵文字が出ない端末で、代わりに出す旗。 */
export const SCOTLAND_FLAG_FALLBACK = "🇬🇧";

const TAG = (c: string) => String.fromCodePoint(0xe0000 + c.charCodeAt(0));

/** 国旗の絵文字。ISO の2文字コードから作る。スコットランドは 🏴 に tag 文字を続けた旗。 */
export function flag(id: string | null | undefined): string {
  if (!id) return "🏳️";
  if (id === SCOTLAND) return `\u{1F3F4}${[..."gbsct"].map(TAG).join("")}\u{E007F}`;
  const iso2 = COUNTRY_BY_ID.get(id)?.iso2;
  if (!iso2 || iso2.length !== 2) return "🏳️";
  return [...iso2].map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join("");
}

// ---- 日本 ----

export const PREF_NAMES: readonly string[] = [
  "北海道", "青森", "岩手", "宮城", "秋田", "山形", "福島", "茨城", "栃木", "群馬",
  "埼玉", "千葉", "東京", "神奈川", "新潟", "富山", "石川", "福井", "山梨", "長野",
  "岐阜", "静岡", "愛知", "三重", "滋賀", "京都", "大阪", "兵庫", "奈良", "和歌山",
  "鳥取", "島根", "岡山", "広島", "山口", "徳島", "香川", "愛媛", "高知", "福岡",
  "佐賀", "長崎", "熊本", "大分", "宮崎", "鹿児島", "沖縄",
];

/** "01"〜"47" */
export const PREF_IDS: readonly string[] = PREF_NAMES.map((_, i) => String(i + 1).padStart(2, "0"));

export function isPref(id: unknown): id is string {
  return typeof id === "string" && PREF_IDS.includes(id);
}

export function prefName(id: string | null | undefined): string {
  return isPref(id) ? (PREF_NAMES[Number(id) - 1] ?? "") : "";
}

const prefRange = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i).padStart(2, "0"));

/** 地方(日本酒は日本だけなので、国のかわりに地方で選ぶ)。 */
export const AREAS: readonly { name: string; prefs: readonly string[] }[] = [
  { name: "北海道", prefs: prefRange(1, 1) },
  { name: "東北", prefs: prefRange(2, 7) },
  { name: "関東", prefs: prefRange(8, 14) },
  { name: "中部", prefs: prefRange(15, 23) },
  { name: "近畿", prefs: prefRange(24, 30) },
  { name: "中国", prefs: prefRange(31, 35) },
  { name: "四国", prefs: prefRange(36, 39) },
  { name: "九州・沖縄", prefs: prefRange(40, 47) },
];

/** 都道府県の番号から、地方の番号(AREAS の添字)。なければ -1。 */
export function areaIndexOfPref(pref: string | null | undefined): number {
  return pref ? AREAS.findIndex((a) => a.prefs.includes(pref)) : -1;
}

// ---- 産地の候補(国ごとに1つのリスト) ----

export type Region = { name: string; lat: number; lon: number };

const r = (name: string, lat: number, lon: number): Region => ({ name, lat, lon });

export const REGIONS: Readonly<Record<string, readonly Region[]>> = {
  "250": [
    r("ボルドー", 44.84, -0.58), r("ブルゴーニュ", 47.05, 4.85), r("シャンパーニュ", 49.05, 3.95),
    r("ロワール", 47.4, 0.7), r("ローヌ", 44.5, 4.8), r("アルザス", 48.3, 7.4),
    r("ボージョレ", 46.15, 4.65), r("ラングドック", 43.6, 3.3), r("プロヴァンス", 43.6, 5.9),
  ],
  "380": [
    r("ピエモンテ", 44.7, 8.0), r("ロンバルディア", 45.6, 9.9), r("ヴェネト", 45.5, 11.9),
    r("トスカーナ", 43.4, 11.2), r("アブルッツォ", 42.2, 13.9), r("カンパーニア", 40.9, 14.8),
    r("プーリア", 41.0, 16.5), r("シチリア", 37.6, 14.0),
  ],
  "724": [
    r("リアス・バイシャス", 42.4, -8.7), r("リオハ", 42.3, -2.5), r("リベラ・デル・ドゥエロ", 41.6, -3.9),
    r("ペネデス", 41.4, 1.7), r("プリオラート", 41.2, 0.8), r("ヘレス", 36.7, -6.1),
  ],
  "276": [r("モーゼル", 49.9, 7.0), r("ラインガウ", 50.0, 8.0), r("ファルツ", 49.3, 8.1), r("フランケン", 49.8, 10.0)],
  "620": [r("ヴィーニョ・ヴェルデ", 41.7, -8.2), r("ドウロ", 41.15, -7.8), r("アレンテージョ", 38.4, -7.9)],
  [SCOTLAND]: [
    r("アイラ", 55.8, -6.2), r("キャンベルタウン", 55.4, -5.6), r("ローランド", 55.8, -3.8),
    r("ハイランド", 57.2, -4.8), r("スペイサイド", 57.4, -3.3), r("アイランズ", 57.3, -6.3),
  ],
  "826": [r("イングランド", 52.5, -1.5), r("ウェールズ", 52.3, -3.7), r("北アイルランド", 54.6, -6.7)],
  "840": [
    r("ワシントン", 47.3, -120.5), r("オレゴン", 44.9, -123.0), r("ナパ", 38.5, -122.4),
    r("ソノマ", 38.5, -122.9), r("ケンタッキー", 37.8, -85.7),
  ],
  "036": [
    r("マーガレット・リバー", -33.9, 115.0), r("バロッサ", -34.5, 138.9),
    r("ヤラ・バレー", -37.7, 145.5), r("ハンター・バレー", -32.8, 151.3),
  ],
  "554": [r("ホークス・ベイ", -39.6, 176.8), r("マールボロ", -41.5, 173.8), r("セントラル・オタゴ", -45.0, 169.2)],
  "152": [r("カサブランカ", -33.3, -71.4), r("マイポ", -33.7, -70.7), r("コルチャグア", -34.6, -71.1)],
  "032": [r("サルタ", -24.8, -65.4), r("メンドーサ", -33.0, -68.8)],
  "710": [r("ステレンボッシュ", -33.9, 18.85)],
};

export function regionsOf(country: string | null | undefined): readonly Region[] {
  return (country && REGIONS[country]) || [];
}

// ---- お酒の産地の表示・検査 ----

/** 日本酒は日本だけ。ほかの種類は、国を選ぶまで空。 */
export function defaultCountry(kind: Kind): string | null {
  return kind === "sake" ? JAPAN : null;
}

/** 産地の表示(例「新潟」「フランス・ボルドー」「日本」)。産地がなければ空。 */
export function originText(origin: Origin | null | undefined): string {
  if (!origin?.country) return "";
  if (origin.country === JAPAN) return origin.pref ? prefName(origin.pref) : "日本";
  return countryName(origin.country) + (origin.region ? `・${origin.region}` : "");
}

/** 産地の組み合わせが正しいか(都道府県は日本だけ、産地は国の候補にあるものだけ)。 */
export function isValidOrigin(origin: Origin): boolean {
  const { country, pref, region } = origin;
  if (country === null) return pref === null && region === null;
  if (!isCountry(country)) return false;
  if (pref !== null && (country !== JAPAN || !isPref(pref))) return false;
  if (region !== null && !regionsOf(country).some((x) => x.name === region)) return false;
  return true;
}
