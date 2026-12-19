// 傾向の集計の期間(#546)。直近30日・直近90日・全期間を選べる。
// 「今日」は端末のローカル時刻で数える(docs/MONOREPO.md「日付と『今日』の基準」、#369)。
import { addDays } from "../../platform/date";

export type StatsPeriod = "30d" | "90d" | "all";

export const STATS_PERIOD_OPTIONS: readonly { value: StatsPeriod; label: string; days: number | null }[] = [
  { value: "30d", label: "30日", days: 30 },
  { value: "90d", label: "90日", days: 90 },
  { value: "all", label: "すべて", days: null },
];

/** 既定の期間。これまでの見え方を変えないよう「すべて」から始める。 */
export const DEFAULT_STATS_PERIOD: StatsPeriod = "all";

/** 期間の名前(「直近30日」「すべての期間」)。件数の文などに使う。 */
export function statsPeriodLabel(period: StatsPeriod): string {
  const days = STATS_PERIOD_OPTIONS.find((o) => o.value === period)?.days ?? null;
  return days === null ? "すべての期間" : `直近${days}日`;
}

/** 期間の最初の日("YYYY-MM-DD")。全期間は null。今日を含めて数える(直近30日 = 今日と、その前の29日)。 */
export function statsPeriodStart(period: StatsPeriod, today: string): string | null {
  const days = STATS_PERIOD_OPTIONS.find((o) => o.value === period)?.days ?? null;
  return days === null ? null : addDays(today, -(days - 1));
}

/** 期間内の記録だけを返す。全期間ならそのまま返す(同じ配列)。 */
export function filterRecordsByPeriod<T extends { recordDate: string }>(records: readonly T[], period: StatsPeriod, today: string): T[] {
  const start = statsPeriodStart(period, today);
  if (start === null) return records as T[];
  return records.filter((r) => r.recordDate >= start);
}
