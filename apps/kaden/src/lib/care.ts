// お手入れ(docs/SPEC.md §6)。前回からの日数と目安の間隔で状態を出す。

import { CATALOG } from "./catalog";
import { daysBetween, ds } from "./dates";
import { currentEmps, lastCare, statusOf } from "./events";
import type { Emp, KadenState } from "./state";

export type CareStatus = "done" | "due" | "soon" | "ok";

export const CARE_LABEL: Record<CareStatus, string> = {
  done: "きょうやった",
  due: "お手入れどき",
  soon: "そろそろ",
  ok: "すっきり",
};

export interface CareItem {
  e: Emp;
  k: string;
  label: string;
  every: number;
  last: string | null;
  since: number | null;
  /** 前回からの日数 / 間隔。まだ記録が無いときは 0.8(「そろそろ」)。 */
  ratio: number;
  status: CareStatus;
}

export function careStatus(since: number | null, ratio: number): CareStatus {
  if (since === 0) return "done";
  if (ratio >= 1) return "due";
  if (ratio >= 0.75) return "soon";
  return "ok";
}

/** 使っている家電(季節おやすみ・故障中などを除く)のお手入れを、急ぐ順に。 */
export function careItems(s: KadenState, today: Date): CareItem[] {
  const todayS = ds(today);
  const out: CareItem[] = [];
  for (const e of currentEmps(s)) {
    const c = CATALOG[e.key];
    if (statusOf(s, e.id) !== "using") continue;
    if ("seasonal" in c && c.seasonal && c.season[today.getMonth()] === 0) continue;
    for (const task of c.care) {
      const last = lastCare(s, e.id, task.k);
      const since = last ? daysBetween(last, todayS) : null;
      const ratio = since === null ? 0.8 : since / task.every;
      out.push({ e, k: task.k, label: task.label, every: task.every, last, since, ratio, status: careStatus(since, ratio) });
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

export function dueCount(s: KadenState, today: Date): number {
  return careItems(s, today).filter((x) => x.status === "due").length;
}
