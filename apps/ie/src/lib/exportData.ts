import { checksOf, sortItems, yearsOf, type Item } from "@/lib/progress";

/** 書き出しの中身(人が読める形)。年ごとにチェックとメモを並べる。 */
export function exportText(items: readonly Item[], currentYear: number): string {
  const data = {
    app: "いえノート",
    exportedAt: new Date().toISOString(),
    items: sortItems(items).map((item) => ({
      title: item.title,
      month: item.month,
      years: yearsOf(item, currentYear).map((year) => ({
        year,
        checks: checksOf(item, year).map((c) => ({ text: c.text, doneOn: c.doneOn })),
        memo: item.memos[year] ?? "",
      })),
    })),
  };
  return JSON.stringify(data, null, 2);
}
