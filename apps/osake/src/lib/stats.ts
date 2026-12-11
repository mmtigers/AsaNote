// 「これまで」の数え方(docs/SPEC.md §5.2〜§5.4・§6)。画面から切り離して、単体テストする。
import { CUPS_APPROX, type Cups, type Kind } from "./kinds";
import { AREAS, COUNTRIES, JAPAN, areaIndexOfPref } from "./origins";
import type { Drink, Tasting } from "./types";

// ---- 月・カレンダー(日付は "YYYY-MM-DD"。日本時間のローカルの日付として扱う) ----

/** "YYYY-MM-DD" → "YYYY-MM" */
export function monthKey(date: string): string {
  return date.slice(0, 7);
}

function parseMonth(ym: string): [number, number] {
  const [y = 0, m = 1] = ym.split("-").map(Number);
  return [y, m];
}

/** 月を前後にずらす(例 shiftMonth("2026-01", -1) = "2025-12")。 */
export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = parseMonth(ym);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** カレンダーのマス: 1日の前の空きマスの数(日曜始まり)と、その月の日付の並び。 */
export function monthGrid(ym: string): { blanks: number; dates: string[] } {
  const [y, m] = parseMonth(ym);
  const blanks = new Date(y, m - 1, 1).getDay();
  const last = new Date(y, m, 0).getDate();
  return { blanks, dates: Array.from({ length: last }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`) };
}

export type MonthStats = {
  /** 飲んだ日 → その日の記録の量の最大(マスの塗りの濃さ) */
  days: Map<string, Cups>;
  /** 飲んだ日の数(同じ日の複数の記録は1日) */
  dayCount: number;
  /** 杯数のめやす(1杯=1、2〜3杯=2.5、たくさん=4 の合計。正確な量とは言わない) */
  cupsApprox: number;
};

/** 今月の飲んだ日・量・杯数のめやす。tastings は、数えたい人・種類・検索でしぼった記録を渡す。 */
export function monthStats(tastings: readonly Pick<Tasting, "tastedOn" | "cups">[], ym: string): MonthStats {
  const days = new Map<string, Cups>();
  let cupsApprox = 0;
  for (const t of tastings) {
    if (monthKey(t.tastedOn) !== ym) continue;
    cupsApprox += CUPS_APPROX[t.cups];
    days.set(t.tastedOn, Math.max(days.get(t.tastedOn) ?? 0, t.cups) as Cups);
  }
  return { days, dayCount: days.size, cupsApprox };
}

// ---- 飲んだお酒 ----

export type DrinkSummary = {
  drink: Drink;
  /** その人が記録した回数 */
  count: number;
  /** その人が最後に飲んだ日 */
  lastOn: string;
};

/** 自分が記録を付けたお酒(最近飲んだ順)。種類でしぼれる。 */
export function drankDrinks(
  drinks: readonly Drink[],
  tastings: readonly Tasting[],
  who: string,
  kind: Kind | "all" = "all",
): DrinkSummary[] {
  const stats = new Map<string, { count: number; lastOn: string }>();
  for (const t of tastings) {
    if (t.createdBy !== who) continue;
    const s = stats.get(t.drinkId);
    if (!s) stats.set(t.drinkId, { count: 1, lastOn: t.tastedOn });
    else {
      s.count += 1;
      if (t.tastedOn > s.lastOn) s.lastOn = t.tastedOn;
    }
  }
  const out: DrinkSummary[] = [];
  for (const drink of drinks) {
    const s = stats.get(drink.id);
    if (!s || (kind !== "all" && drink.kind !== kind)) continue;
    out.push({ drink, ...s });
  }
  return out.sort((a, b) => b.lastOn.localeCompare(a.lastOn) || a.drink.name.localeCompare(b.drink.name, "ja"));
}

/** 名前に文字を含むお酒(検索)。空の文字ではしぼらない(全部返す)。 */
export function searchDrinks<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const q = query.trim();
  return q ? items.filter((d) => d.name.includes(q)) : [...items];
}

// ---- 産地の数 ----

export type OriginCounts = {
  /** 国(数字コード・"sct")→ 本数 */
  countries: Map<string, number>;
  /** 都道府県("01"〜"47")→ 本数 */
  prefs: Map<string, number>;
  /** 国 → (産地の名前 → 本数) */
  regions: Map<string, Map<string, number>>;
  /** 地方(AREAS の添字)→ 本数 */
  areas: Map<number, number>;
};

const bump = <K>(m: Map<K, number>, key: K) => m.set(key, (m.get(key) ?? 0) + 1);

/** 産地ごとの本数。drinks は、自分が記録を付けた(見える)お酒だけを渡す。産地のないお酒は数えない。 */
export function originCounts(drinks: readonly Pick<Drink, "origin">[]): OriginCounts {
  const counts: OriginCounts = { countries: new Map(), prefs: new Map(), regions: new Map(), areas: new Map() };
  for (const { origin } of drinks) {
    if (!origin.country) continue;
    bump(counts.countries, origin.country);
    if (origin.country === JAPAN && origin.pref) {
      bump(counts.prefs, origin.pref);
      const area = areaIndexOfPref(origin.pref);
      if (area >= 0) bump(counts.areas, area);
    }
    if (origin.region) {
      let byRegion = counts.regions.get(origin.country);
      if (!byRegion) counts.regions.set(origin.country, (byRegion = new Map()));
      bump(byRegion, origin.region);
    }
  }
  return counts;
}

/** 国のチップの並び: 飲んだ国を本数の多い順(同じならリストの先の国)。 */
export function countriesByCount(counts: ReadonlyMap<string, number>): { id: string; count: number }[] {
  const order = new Map(COUNTRIES.map((c, i) => [c.id, i]));
  return [...counts]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
}

/** その日のお酒の産地のうち、本数がいちばん多い国(同じならリストの先の国)。産地のないお酒だけなら null。 */
export function dominantCountry(drinks: readonly Pick<Drink, "origin">[]): string | null {
  return countriesByCount(originCounts(drinks).countries)[0]?.id ?? null;
}

/** 飲んだ都道府県の数(「〇 / 47 都道府県」の左)。 */
export function prefCount(counts: OriginCounts): number {
  return counts.prefs.size;
}

export const PREF_TOTAL = 47;
export const AREA_COUNT = AREAS.length;
