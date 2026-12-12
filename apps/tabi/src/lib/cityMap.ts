// 市区町村の地図データ(src/data/cityMaps/NN.json。scripts/build-city-maps.mjs が作る。docs/SPEC.md §9.5)。
export type CityShape = {
  /** 5桁の全国地方公共団体コード(政令指定都市は、区をまとめた市のコード。下2桁が 00) */
  c: string;
  /** 市区町村の名前 */
  n: string;
  /** 地図の道筋(島だけの市町村などは、描かないので無い) */
  d?: string;
  /** 名前を出す位置 */
  p?: [number, number];
};
export type CityMapData = { w: number; h: number; cities: CityShape[] };

/** 県の番号("01"〜"47")から、市区町村の地図を読み込む。県ごとに別のファイルなので、開いた県の分だけ読む。 */
export async function loadCityMap(pref: string): Promise<CityMapData | null> {
  if (!/^(0[1-9]|[1-3][0-9]|4[0-7])$/.test(pref)) return null;
  try {
    const mod = (await import(`@/data/cityMaps/${pref}.json`)) as { default: CityMapData };
    return mod.default;
  } catch {
    return null;
  }
}

/** 回数(名前ごと)を、地図の市区町村の順に当てはめる。地図にない名前の回数は別に返す(「その他」)。 */
export function matchCounts(data: CityMapData, counts: Record<string, number>): { byCode: Record<string, number>; unmatched: string[] } {
  const byCode: Record<string, number> = {};
  const used = new Set<string>();
  for (const c of data.cities) {
    const n = counts[c.n];
    if (n) {
      byCode[c.c] = n;
      used.add(c.n);
    }
  }
  return { byCode, unmatched: Object.keys(counts).filter((k) => !used.has(k)) };
}
