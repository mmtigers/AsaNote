// はたらき時間(目安)と札(docs/SPEC.md §5)。保存せず、毎回状態から計算する。

import { CATALOG, SAY, USAGE, type BadgeKind } from "./catalog";
import { addDays, ds } from "./dates";
import type { Emp, KadenState } from "./state";

/** FNV-1a(32bit)。同じ文字列なら、いつ・どの端末でも同じ値。 */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 0.85〜1.15 のゆらぎ。 */
export function jitter(seed: string): number {
  return 0.85 + ((hash(seed) % 10000) / 10000) * 0.3;
}

export function isHoliday(s: KadenState, date: string): boolean {
  return s.holidays.some((h) => date >= h.from && date <= h.to);
}

/** その日の「いつもの量」(ゆらぎ・記録を入れない)。 */
export function usualDay(s: KadenState, e: Emp, d: Date): number {
  const c = CATALOG[e.key];
  if ("alwaysOn" in c && c.alwaysOn) return 24;
  const base = "base" in c ? c.base : 0;
  const season = "season" in c ? (c.season[d.getMonth()] ?? 1) : 1;
  const pp = "pp" in c ? c.pp : 0;
  return base * season * (1 + pp * (s.company.family - 4)) * USAGE[e.usage].factor;
}

export function dayHours(s: KadenState, e: Emp, d: Date): number {
  const date = ds(d);
  const c = CATALOG[e.key];
  if (e.since && date >= e.since && e.status !== "active") return 0;
  if ("alwaysOn" in c && c.alwaysOn) return 24;
  if (isHoliday(s, date)) return 0;
  const rs = s.reports.filter((r) => r.emp === e.id && r.date === date);
  if (rs.some((r) => r.kind === "off")) return 0;
  const extra = "extra" in c ? c.extra : 1;
  return usualDay(s, e, d) * jitter(s.company.name + e.id + date) + rs.filter((r) => r.kind === "extra").length * extra;
}

export interface MonthWork {
  sum: number;
  usual: number;
  /** 1日から今日までの、日ごとの時間。 */
  days: number[];
  /** sum / usual(いつもの量が0なら0)。 */
  ratio: number;
}

export function monthOf(s: KadenState, e: Emp, today: Date): MonthWork {
  const first = new Date(today.getFullYear(), today.getMonth(), 1, 12);
  const last = ds(today);
  const days: number[] = [];
  let sum = 0;
  let usual = 0;
  for (let d = first; ds(d) <= last; d = addDays(d, 1)) {
    const h = dayHours(s, e, d);
    days.push(h);
    sum += h;
    usual += usualDay(s, e, d);
  }
  return { sum, usual, days, ratio: usual > 0 ? sum / usual : 0 };
}

export const BADGE_LABEL: Record<BadgeKind, string> = {
  nyuin: "修理中",
  kaikin: "毎日おしごと",
  zangyo: "がんばりすぎ",
  futsu: "いつもどおり",
  hima: "ひま",
  yasumi: "季節おやすみ",
  yukyu: "旅行でおやすみ",
};

export interface Badge {
  kind: BadgeKind;
  label: string;
}

export function badgeOf(s: KadenState, e: Emp, m: MonthWork, today: Date): Badge {
  const c = CATALOG[e.key];
  if (e.status === "hospital") return { kind: "nyuin", label: "修理中" };
  if (e.status === "storage") return { kind: "yasumi", label: "しまってある" };
  if ("alwaysOn" in c && c.alwaysOn) return { kind: "kaikin", label: BADGE_LABEL.kaikin };
  if ("seasonal" in c && c.seasonal && c.season[today.getMonth()] === 0) return { kind: "yasumi", label: BADGE_LABEL.yasumi };
  if (isHoliday(s, ds(today))) return { kind: "yukyu", label: BADGE_LABEL.yukyu };
  if (m.ratio >= 1.2) return { kind: "zangyo", label: BADGE_LABEL.zangyo };
  if (m.ratio <= 0.5) return { kind: "hima", label: BADGE_LABEL.hima };
  return { kind: "futsu", label: BADGE_LABEL.futsu };
}

export interface EmpStat {
  e: Emp;
  m: MonthWork;
  b: Badge;
}

export function activeEmps(s: KadenState): Emp[] {
  return s.emps.filter((e) => e.status !== "retired");
}

/** 一覧に出す家電(買い替えたものを除く)を、今月の時間の多い順に。 */
export function stats(s: KadenState, today: Date): EmpStat[] {
  return activeEmps(s)
    .map((e) => {
      const m = monthOf(s, e, today);
      return { e, m, b: badgeOf(s, e, m, today) };
    })
    .sort((a, b) => b.m.sum - a.m.sum);
}

/** きょうの主役: がんばりすぎの中でいちばん割合の高い家電。いなければ「いつもどおり」の家電から日替わり。 */
export function starOf(list: EmpStat[], today: Date): { star: EmpStat; overworked: boolean } | null {
  if (!list.length) return null;
  const over = list.filter((x) => x.b.kind === "zangyo").sort((a, b) => b.m.ratio - a.m.ratio)[0];
  if (over) return { star: over, overworked: true };
  const pool = list.filter((x) => x.b.kind === "futsu" && !("alwaysOn" in CATALOG[x.e.key]));
  const daily = pool[hash(ds(today)) % Math.max(1, pool.length)];
  return { star: daily ?? list[0]!, overworked: false };
}

export function sayOf(e: Emp, kind: BadgeKind, today: Date): string {
  const own = (CATALOG[e.key] as { say?: Partial<Record<BadgeKind, string>> }).say?.[kind];
  if (own) return own;
  const lines = SAY[kind];
  return lines[hash(e.id + ds(today)) % lines.length] ?? "";
}

/** 時間の表示。1時間未満は分、10時間未満は小数1桁、目安なので「約」を付ける。 */
export function fmtH(h: number, exact = false): string {
  if (h <= 0) return "0時間";
  if (h < 1) return `約${Math.max(1, Math.round(h * 60))}分`;
  const v = h < 10 ? Math.round(h * 10) / 10 : Math.round(h);
  return `${exact ? "" : "約"}${v.toLocaleString("ja-JP")}時間`;
}

export function yen(n: number): string {
  return `${Math.round(n).toLocaleString("ja-JP")}円`;
}
