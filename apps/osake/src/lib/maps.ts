import raw from "@/data/maps.json";
import { AREAS, JAPAN, REGIONS } from "./origins";

// 産地の地図データ(scripts/build-maps.mjs が作る。docs/SPEC.md §7)。表示のときに地図ライブラリは使わない。

export type BBox = readonly [number, number, number, number];
export type JapanMap = { w: number; h: number; prefs: Record<string, { d: string; bb: BBox }> };
export type CountryMap = { w: number; h: number; d: string; scale: number; tx: number; ty: number; bb: BBox };
type MapsFile = { japan: JapanMap; countries: Record<string, CountryMap>; source: string };

const maps = raw as unknown as MapsFile;

export const JAPAN_MAP: JapanMap = maps.japan;
export const MAP_SOURCE = maps.source;

/** 国の地図(日本は JAPAN_MAP を使う)。地図のない国は null。 */
export function countryMap(country: string | null | undefined): CountryMap | null {
  return (country && maps.countries[country]) || null;
}

/** 緯度・経度を、国の地図(メルカトル図法)の上の位置にする。 */
export function projectToCountryMap(map: CountryMap, lat: number, lon: number): { x: number; y: number } {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lon * Math.PI) / 180;
  return { x: map.scale * lambda + map.tx, y: -map.scale * Math.log(Math.tan(Math.PI / 4 + phi / 2)) + map.ty };
}

/** 国の中の産地(点の位置つき)。地図のない国・候補のない国は空。 */
export function regionPoints(country: string): { name: string; x: number; y: number }[] {
  const map = countryMap(country);
  if (!map) return [];
  return (REGIONS[country] ?? []).map((r) => ({ name: r.name, ...projectToCountryMap(map, r.lat, r.lon) }));
}

/** 日本の地図を、地方に拡大するときの表示範囲(viewBox)。null なら全国。 */
export function japanViewBox(area: number | null): string {
  const { w, h } = JAPAN_MAP;
  const a = area === null ? undefined : AREAS[area];
  if (!a) return `0 0 ${w} ${h}`;
  const boxes = a.prefs.map((id) => JAPAN_MAP.prefs[id]?.bb).filter((b): b is BBox => !!b);
  if (boxes.length === 0) return `0 0 ${w} ${h}`;
  const pad = 12;
  const x0 = Math.min(...boxes.map((b) => b[0])) - pad;
  const y0 = Math.min(...boxes.map((b) => b[1])) - pad;
  const x1 = Math.max(...boxes.map((b) => b[2])) + pad;
  const y1 = Math.max(...boxes.map((b) => b[3])) + pad;
  return `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`;
}

export const isJapan = (country: string | null | undefined) => country === JAPAN;
