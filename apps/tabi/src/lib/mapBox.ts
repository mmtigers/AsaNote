import { PREF_IDS, boxOfPrefs, regionBox } from "@note/core/map/japan";

/**
 * 日本地図の表示範囲(viewBox の数4つ)。地方は共通の regionBox。
 * 全国は、地図データ全体の四角ではなく47県の四角(沖縄の枠を含む)に余白を足す。全体の四角だと、日本が左に寄って見える。
 */
export function mapBox(region: number | null): [number, number, number, number] {
  return region === null ? boxOfPrefs(PREF_IDS, 12) : regionBox(region);
}
