// できごとから、家電の「いま」を計算する(docs/SPEC.md v0.3 §4)。保存はせず、毎回ここから出す。

import { CATALOG, EVENT_KINDS, type CatalogKey, type EventKind } from "./catalog";
import type { Emp, KadenEvent, KadenState } from "./state";

export type EmpStatus = "using" | "broken" | "gone";

export const STATUS_LABEL: Record<EmpStatus, string> = { using: "使用中", broken: "故障中", gone: "手放した" };

/** 新しい順(同じ日は、あとから足したもの=配列の後ろを先に)。 */
export function newestFirst(events: readonly KadenEvent[]): KadenEvent[] {
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i))
    .map((x) => x.e);
}

export function eventsOf(s: KadenState, empId: string): KadenEvent[] {
  return newestFirst(s.events.filter((e) => e.emp === empId));
}

/** date 時点の状態。手放したが一度でもあれば gone。いちばん新しい「こわれた」が「なおした」より後なら broken。 */
export function statusAt(events: readonly KadenEvent[], date: string | null = null): EmpStatus {
  const list = date ? events.filter((e) => e.date <= date) : events;
  if (list.some((e) => e.kind === "disposed")) return "gone";
  let lastBroke = "";
  let lastFixed = "";
  for (const e of list) {
    if (e.kind === "broke" && e.date >= lastBroke) lastBroke = e.date;
    if (e.kind === "repaired" && e.date >= lastFixed) lastFixed = e.date;
  }
  // 同じ日に「こわれた」と「なおした」があれば、なおったものとみなす。
  return lastBroke && lastBroke > lastFixed ? "broken" : "using";
}

export function statusOf(s: KadenState, empId: string): EmpStatus {
  return statusAt(s.events.filter((e) => e.emp === empId));
}

/** いまいる(手放していない)家電。 */
export function currentEmps(s: KadenState): Emp[] {
  return s.emps.filter((e) => statusOf(s, e.id) !== "gone");
}

export function goneEmps(s: KadenState): Emp[] {
  return s.emps.filter((e) => statusOf(s, e.id) === "gone");
}

/** うちに来た年。「買った」のできごとのうち、いちばん古い日の年。なければ家電に入れた年。 */
export function sinceYear(s: KadenState, e: Emp): number {
  const dates = s.events.filter((x) => x.emp === e.id && x.kind === "bought").map((x) => x.date).sort();
  return dates[0] ? Number(dates[0].slice(0, 4)) : e.year;
}

/** 使っている年数(手放した家電は、手放した日の年まで)。 */
export function ageYears(s: KadenState, e: Emp, today: Date): number {
  const end = s.events.filter((x) => x.emp === e.id && x.kind === "disposed").map((x) => x.date).sort()[0];
  const endYear = end ? Number(end.slice(0, 4)) : today.getFullYear();
  return Math.max(0, endYear - sinceYear(s, e));
}

/** 前回そのお手入れをした日。 */
export function lastCare(s: KadenState, empId: string, careKey: string): string | null {
  let last: string | null = null;
  for (const e of s.events) if (e.emp === empId && e.kind === "care" && e.careKey === careKey && (!last || e.date > last)) last = e.date;
  return last;
}

/** 買った・なおしたのお金の合計(円)。 */
export function totalCost(events: readonly KadenEvent[]): number {
  return events.reduce((sum, e) => sum + (e.kind === "bought" || e.kind === "repaired" ? (e.amount ?? 0) : 0), 0);
}

export function repairCount(events: readonly KadenEvent[]): number {
  return events.filter((e) => e.kind === "repaired").length;
}

/** いちばん新しい「買った」の保証の期限(日付)。無ければ null。 */
export function warrantyOf(events: readonly KadenEvent[]): string | null {
  const bought = newestFirst(events.filter((e) => e.kind === "bought" && e.warrantyUntil));
  return bought[0]?.warrantyUntil ?? null;
}

export function displayName(e: Emp): string {
  return e.name?.trim() || CATALOG[e.key].name;
}

export function kindLabel(kind: EventKind): string {
  return EVENT_KINDS[kind].label;
}

export function catalogName(key: CatalogKey): string {
  return CATALOG[key].name;
}
