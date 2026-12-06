// 進み具合の計算(docs/SPEC.md §6)。画面と DB から切り離した純粋な関数だけを置く。

export interface Check {
  id: string;
  itemId: string;
  year: number;
  text: string;
  sort: number;
  /** 済ませた日("YYYY-MM-DD")。null ならまだ。 */
  doneOn: string | null;
  doneBy: string | null;
}

export interface Item {
  id: string;
  title: string;
  /** 1〜12。 */
  month: number;
  checks: Check[];
  /** 年 → メモ。 */
  memos: Record<number, string>;
}

export interface Progress {
  done: number;
  total: number;
}

export const MAX_TITLE_LENGTH = 30;
export const MAX_CHECK_LENGTH = 60;
export const MAX_MEMO_LENGTH = 2000;

/** その年のチェック(並び順つき)。 */
export function checksOf(item: Item, year: number): Check[] {
  return item.checks.filter((c) => c.year === year).sort((a, b) => a.sort - b.sort);
}

export function progressOf(item: Item, year: number): Progress {
  const list = checksOf(item, year);
  return { done: list.filter((c) => c.doneOn).length, total: list.length };
}

/** そろった項目: チェックが1つ以上あり、すべて済んでいる。 */
export function isComplete(item: Item, year: number): boolean {
  const { done, total } = progressOf(item, year);
  return total >= 1 && done === total;
}

/** 項目に記録のある年(新しい順)。 */
export function yearsOf(item: Item, currentYear: number): number[] {
  const years = new Set<number>([currentYear]);
  for (const c of item.checks) years.add(c.year);
  for (const y of Object.keys(item.memos)) years.add(Number(y));
  return [...years].sort((a, b) => b - a);
}

/** 今月の項目: 月が今月で、今年のチェックがある。 */
export function thisMonthItems(items: readonly Item[], month: number, year: number): Item[] {
  return items.filter((i) => i.month === month && checksOf(i, year).length > 0);
}

/** 持ち越し: 月が今月より前で、今年のチェックがあり、まだそろっていない。月の早い順。 */
export function carriedOver(items: readonly Item[], month: number, year: number): Item[] {
  return items
    .filter((i) => i.month < month && checksOf(i, year).length > 0 && !isComplete(i, year))
    .sort((a, b) => a.month - b.month || a.title.localeCompare(b.title, "ja"));
}

/** 去年に済ませた日: 去年の分がそろっているとき、いちばん遅い済んだ日。 */
export function lastYearDoneDate(item: Item, year: number): string | null {
  if (!isComplete(item, year - 1)) return null;
  const dates = checksOf(item, year - 1).flatMap((c) => (c.doneOn ? [c.doneOn] : []));
  return dates.sort().at(-1) ?? null;
}

/** 全体の進み(今年の全チェック)。 */
export function totalProgress(items: readonly Item[], year: number): Progress {
  let done = 0;
  let total = 0;
  for (const i of items) {
    const p = progressOf(i, year);
    done += p.done;
    total += p.total;
  }
  return { done, total };
}

/** 月 → 項目の並び(月の早い順、同じ月は名前順)。 */
export function sortItems(items: readonly Item[]): Item[] {
  return [...items].sort((a, b) => a.month - b.month || a.title.localeCompare(b.title, "ja"));
}

/** チェックの文言として使える形に整える。空なら null。 */
export function cleanText(text: string, max: number): string | null {
  const t = text.trim();
  if (!t) return null;
  return t.slice(0, max);
}

/** "2026-03-14" → "3月14日"。 */
export function formatDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
}
