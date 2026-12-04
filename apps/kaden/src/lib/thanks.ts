// ありがとう(家電が代わりにやってくれた家事。docs/SPEC.md §6)。

import { CATALOG } from "./catalog";
import type { Emp, KadenState } from "./state";
import { activeEmps, fmtH, monthOf, yen } from "./work";

export interface ThanksItem {
  e: Emp;
  label: string;
  hours: number;
}

export function thanksItems(s: KadenState, today: Date): ThanksItem[] {
  return activeEmps(s)
    .flatMap((e): ThanksItem[] => {
      const c = CATALOG[e.key];
      if (!("chore" in c)) return [];
      const hours = monthOf(s, e, today).sum * c.chore.factor;
      return hours > 0 ? [{ e, label: c.chore.label, hours }] : [];
    })
    .sort((a, b) => b.hours - a.hours);
}

export function totalHours(items: ThanksItem[]): number {
  return items.reduce((sum, x) => sum + x.hours, 0);
}

/** 家族に送る文章。 */
export function shareText(s: KadenState, today: Date): string {
  const items = thanksItems(s, today);
  const total = totalHours(items);
  return [
    `【かでんノート】${s.company.name}の${today.getMonth() + 1}月（${today.getDate()}日まで）`,
    `家電が代わりにやってくれた家事：${fmtH(total)}`,
    `時給${s.company.wage.toLocaleString("ja-JP")}円で${yen(total * s.company.wage)}分！`,
    ...items.map((x) => `・${CATALOG[x.e.key].name}：${x.label} ${fmtH(x.hours)}`),
  ].join("\n");
}
