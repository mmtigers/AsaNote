// 回数・地図の濃さ・行った都道府県と国の数・年ごと(docs/SPEC.md §6)。
import type { Place } from "./types";
import { visitCount, visitedPlaces } from "./places";
import { PREF_IDS } from "@note/core/map/japan";

/** 回数を5段階にする(0 は色なし)。0 / 1 / 2〜3 / 4〜6 / 7以上。 */
export function heatLevel(n: number): 0 | 1 | 2 | 3 | 4 {
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n <= 3) return 2;
  if (n <= 6) return 3;
  return 4;
}

const visitKeys = (places: Place[]): Set<string> => {
  const keys = new Set<string>();
  for (const p of places) for (const v of p.visits) keys.add(`${p.id}|${v.visitedOn}`);
  return keys;
};

/** 都道府県ごとの回数(行った日の数の合計。同じ場所の同じ日は1回)。 */
export function prefCounts(places: Place[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pref of PREF_IDS) {
    const n = visitKeys(visitedPlaces(places).filter((p) => p.country === "JP" && p.pref === pref)).size;
    if (n > 0) out[pref] = n;
  }
  return out;
}

/** 市区町村ごとの回数(県の中)。 */
export function cityCounts(places: Place[], pref: string): Record<string, number> {
  const out: Record<string, number> = {};
  const byCity = new Map<string, Place[]>();
  for (const p of visitedPlaces(places)) {
    if (p.country !== "JP" || p.pref !== pref || !p.city) continue;
    byCity.set(p.city, [...(byCity.get(p.city) ?? []), p]);
  }
  for (const [city, ps] of byCity) out[city] = visitKeys(ps).size;
  return out;
}

export type Totals = { prefs: number; places: number; countries: number };

/** 行った都道府県の数・行った場所の数・行った国の数(日本を除く、海外の国)。 */
export function totals(places: Place[]): Totals {
  const v = visitedPlaces(places);
  const prefs = new Set(v.filter((p) => p.country === "JP" && p.pref).map((p) => p.pref));
  const countries = new Set(v.filter((p) => p.country !== "JP").map((p) => p.country));
  return { prefs: prefs.size, places: v.length, countries: countries.size };
}

export type YearMonth = { month: number; placeIds: string[]; firstDay: string };
export type YearSummary = {
  year: number;
  /** 行った日ののべ数 */
  visits: number;
  places: number;
  months: YearMonth[];
  /** スタンプがある月の数 */
  monthsFilled: number;
};

/** 年のチップに出す、年ごとの回数(新しい年が先)。 */
export function yearList(places: Place[]): { year: number; visits: number }[] {
  const m = new Map<number, number>();
  for (const p of visitedPlaces(places))
    for (const v of p.visits) {
      const y = Number(v.visitedOn.slice(0, 4));
      m.set(y, (m.get(y) ?? 0) + 1);
    }
  return [...m].map(([year, visits]) => ({ year, visits })).sort((a, b) => b.year - a.year);
}

/** 年ごと: 「行った日」を月に分ける。同じ月の同じ場所は1つにして、日付は先の日を出す。 */
export function yearSummary(places: Place[], year: number): YearSummary {
  const months: YearMonth[] = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, placeIds: [], firstDay: "" }));
  const first = new Map<string, string>();
  let visits = 0;
  const placeIds = new Set<string>();
  for (const p of visitedPlaces(places))
    for (const v of p.visits) {
      if (Number(v.visitedOn.slice(0, 4)) !== year) continue;
      visits++;
      placeIds.add(p.id);
      const key = `${v.visitedOn.slice(5, 7)}|${p.id}`;
      const cur = first.get(key);
      if (!cur || v.visitedOn < cur) first.set(key, v.visitedOn);
    }
  const sorted = [...first].sort((a, b) => (a[1] < b[1] ? -1 : 1));
  for (const [key, day] of sorted) {
    const [mm = "01", pid = ""] = key.split("|");
    const slot = months[Number(mm) - 1];
    if (!slot) continue;
    slot.placeIds.push(pid);
    if (!slot.firstDay || day < slot.firstDay) slot.firstDay = day;
  }
  return { year, visits, places: placeIds.size, months, monthsFilled: months.filter((m) => m.placeIds.length > 0).length };
}

/** その年に初めて行った都道府県の数。 */
export function firstTimePrefsInYear(places: Place[], year: number): number {
  const firstYear = new Map<string, number>();
  for (const p of visitedPlaces(places)) {
    if (p.country !== "JP" || !p.pref) continue;
    for (const v of p.visits) {
      const y = Number(v.visitedOn.slice(0, 4));
      const cur = firstYear.get(p.pref);
      if (cur === undefined || y < cur) firstYear.set(p.pref, y);
    }
  }
  return [...firstYear.values()].filter((y) => y === year).length;
}

export { visitCount };
