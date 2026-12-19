// 裏の設定「株式会社〇〇家」(docs/SPEC.md §7)。社員証とうらメニューでだけ使う。

import { CATALOG, DEPT } from "./catalog";
import { displayName } from "./events";
import type { Emp } from "./state";

export function yearsOf(e: Emp, today: Date): number {
  return Math.max(0, today.getFullYear() - e.year);
}

/** 役職: 1年まで主任、3年まで課長、6年まで部長、7年から本部長。 */
export function rankOf(e: Emp, today: Date): string {
  const y = yearsOf(e, today);
  if (y <= 1) return "主任";
  if (y <= 3) return "課長";
  if (y <= 6) return "部長";
  return "本部長";
}

/** 季節家電はパート、それ以外は「部署 役職」。 */
export function titleOf(e: Emp, today: Date): string {
  const c = CATALOG[e.key];
  if ("seasonal" in c && c.seasonal) return "パート";
  return `${DEPT[e.room]} ${rankOf(e, today)}`;
}

export function shortRank(e: Emp, today: Date): string {
  const c = CATALOG[e.key];
  return "seasonal" in c && c.seasonal ? "パート" : rankOf(e, today);
}

export function nameOf(e: Emp): string {
  return `${displayName(e)}さん`;
}

export function employeeNo(e: Emp): string {
  return String(e.no).padStart(4, "0");
}
