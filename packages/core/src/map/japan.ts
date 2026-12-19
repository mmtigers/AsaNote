import raw from "./japanMap.json";

// 日本地図(都道府県)の共通データと、表示範囲の計算。お酒ノートの産地の地図と、たびノートの「行った」の地図が使う。
// データは国土地理院の地球地図日本(jpn-atlas, BSD-3-Clause)を簡略化したもの(apps/osake/scripts/build-maps.mjs が作る)。

export type BBox = readonly [number, number, number, number];
export type JapanMap = { w: number; h: number; prefs: Record<string, { d: string; bb: BBox }> };

export const JAPAN_MAP: JapanMap = raw as unknown as JapanMap;
export const JAPAN_MAP_SOURCE = "jpn-atlas(国土地理院 地球地図日本、BSD-3-Clause)";

/** 都道府県の名前(県・府・都を付けない)。"01"〜"47" の順。 */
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

/** 短い名前(「京都」)。番号でなければ空。 */
export function prefName(id: string | null | undefined): string {
  return isPref(id) ? (PREF_NAMES[Number(id) - 1] ?? "") : "";
}

/** 正式な名前(「京都府」)。番号でなければ空。 */
export function prefFullName(id: string | null | undefined): string {
  const n = prefName(id);
  if (!n) return "";
  if (n === "北海道") return n;
  if (n === "東京") return "東京都";
  if (n === "京都" || n === "大阪") return `${n}府`;
  return `${n}県`;
}

export const prefRange = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i).padStart(2, "0"));

/** 地方(九州と沖縄は分ける)。 */
export const REGIONS: readonly { name: string; prefs: readonly string[] }[] = [
  { name: "北海道", prefs: prefRange(1, 1) },
  { name: "東北", prefs: prefRange(2, 7) },
  { name: "関東", prefs: prefRange(8, 14) },
  { name: "中部", prefs: prefRange(15, 23) },
  { name: "近畿", prefs: prefRange(24, 30) },
  { name: "中国", prefs: prefRange(31, 35) },
  { name: "四国", prefs: prefRange(36, 39) },
  { name: "九州", prefs: prefRange(40, 46) },
  { name: "沖縄", prefs: prefRange(47, 47) },
];

/** 都道府県の番号から、地方の番号(REGIONS の添字)。なければ -1。 */
export function regionIndexOfPref(pref: string | null | undefined): number {
  return pref ? REGIONS.findIndex((r) => r.prefs.includes(pref)) : -1;
}

// ---- 表示範囲 ----

/** 道筋(d)の、いちばん大きい島の外接する四角。島が1つも読めなければ null。 */
export function mainIslandBox(d: string): BBox | null {
  let best: BBox | null = null;
  let bestArea = -1;
  for (const ring of d.split("Z")) {
    const nums = (ring.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (nums.length < 6) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      x0 = Math.min(x0, nums[i]!); x1 = Math.max(x1, nums[i]!);
      y0 = Math.min(y0, nums[i + 1]!); y1 = Math.max(y1, nums[i + 1]!);
    }
    const area = (x1 - x0) * (y1 - y0);
    if (area > bestArea) { bestArea = area; best = [x0, y0, x1, y1]; }
  }
  return best;
}

/** 沖縄を、天気予報の地図のように左上の海に、大きくして置く(拡大率と置く位置)。 */
export const OKINAWA_SCALE = 2;
export const OKINAWA_POS: readonly [number, number] = [10, 84];

export type OkinawaInset = { transform: string; box: BBox; frame: string };

/** 沖縄の移動(SVG の transform)・移動後の四角・区切りの折れ線(points)。 */
export function okinawaInset(map: JapanMap = JAPAN_MAP): OkinawaInset {
  const b0 = mainIslandBox(map.prefs["47"]?.d ?? "") ?? map.prefs["47"]?.bb ?? [0, 0, 1, 1];
  const [px, py] = OKINAWA_POS;
  const s = OKINAWA_SCALE;
  const tx = px - b0[0] * s;
  const ty = py - b0[1] * s;
  const box: BBox = [px, py, px + (b0[2] - b0[0]) * s, py + (b0[3] - b0[1]) * s];
  const R = box[2] + 14, T = box[1] - 36, B = box[3] + 10;
  return {
    transform: `translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${s})`,
    box,
    frame: `${R},${T} ${R},${B} ${R - 26},${B + 22} 2,${B + 22}`,
  };
}

/** 県ごとの表示の四角。各県は「いちばん大きい島」だけで決める(離島を含めると拡大がずれる)。沖縄は移動後の位置。 */
export function prefBoxes(map: JapanMap = JAPAN_MAP): Record<string, BBox> {
  const out: Record<string, BBox> = {};
  for (const [id, p] of Object.entries(map.prefs)) {
    out[id] = id === "47" ? okinawaInset(map).box : (mainIslandBox(p.d) ?? p.bb);
  }
  return out;
}

/** 県の四角を合わせて余白(pad)を足し、viewBox の数4つ [x, y, 幅, 高さ] にする。 */
export function boxOfPrefs(ids: readonly string[], pad: number, boxes: Record<string, BBox> = prefBoxes()): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) {
    const b = boxes[id];
    if (!b) continue;
    x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
  }
  if (!Number.isFinite(x0)) return [0, 0, JAPAN_MAP.w, JAPAN_MAP.h];
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
}

/** 地方の表示範囲(viewBox の数4つ)。null なら全国(47県の四角を合わせる。地図データの全体の四角だと、日本が左に寄って見える)。 */
export function regionBox(region: number | null, pad = 12): [number, number, number, number] {
  const r = region === null ? undefined : REGIONS[region];
  if (!r) return boxOfPrefs(PREF_IDS, pad);
  return boxOfPrefs(r.prefs, pad);
}
