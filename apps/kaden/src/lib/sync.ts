// 画面の状態(KadenState)とサーバーの行の受け渡し(docs/SPEC.md §9.4)。サーバーには触れない純粋な関数だけを置く。
//
// - diffState: 操作の前後の状態を比べて、サーバーへ送る変更(行の追加・更新・削除)を作る。
// - prepareForServer: 端末の記録(v0.1)や書き出したデータを、サーバーの制約に合う形に整える(ID を UUID に付け替える等)。

import { CATALOG, isCatalogKey, isIncidentKey } from "./catalog";
import type { Emp, Holiday, Incident, KadenState, Report } from "./state";

export type Table = "kaden_appliances" | "kaden_reports" | "kaden_incidents" | "kaden_holidays" | "kaden_thanks" | "kaden_care";

export type Op =
  | { kind: "updateHome"; values: { name: string; president: string; family: number; wage: number } }
  | { kind: "insert"; table: Table; rows: Record<string, unknown>[] }
  | { kind: "update"; table: Table; match: Record<string, string>; values: Record<string, unknown> }
  | { kind: "delete"; table: Table; match: Record<string, string> };

export const applianceRow = (homeId: string, e: Emp) => ({
  id: e.id,
  home_id: homeId,
  no: e.no,
  kind: e.key,
  year: e.year,
  usage: e.usage,
  room: e.room,
  status: e.status,
  since: e.since,
});
export const reportRow = (homeId: string, r: Report) => ({ id: r.id, home_id: homeId, appliance_id: r.emp, date: r.date, kind: r.kind, tk: r.kind === "tattle" ? (r.tk ?? null) : null });
export const incidentRow = (homeId: string, i: Incident) => ({ id: i.id, home_id: homeId, appliance_id: i.emp, tpl: i.tpl, date: i.date, pick: i.pick });
export const holidayRow = (homeId: string, h: Holiday) => ({ id: h.id, home_id: homeId, from_date: h.from, to_date: h.to });
export const thanksRow = (homeId: string, month: string) => ({ home_id: homeId, month });
export function careRow(homeId: string, key: string, lastDone: string) {
  const [applianceId = "", careKey = ""] = key.split(":");
  return { appliance_id: applianceId, care_key: careKey, home_id: homeId, last_done: lastDone };
}

function byId<T extends { id: string }>(list: readonly T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

/** 状態の変化を、サーバーへ送る変更にする。外部キーの順(家電を先に足し、家電を消すのは最後)に並べる。 */
export function diffState(homeId: string, prev: KadenState, next: KadenState): Op[] {
  const ops: Op[] = [];
  const pc = prev.company;
  const nc = next.company;
  if (pc.name !== nc.name || pc.president !== nc.president || pc.family !== nc.family || pc.wage !== nc.wage) {
    ops.push({ kind: "updateHome", values: { name: nc.name, president: nc.president, family: nc.family, wage: nc.wage } });
  }

  // 家電: 足す・直す(種類・番号は直さない)
  const prevEmps = byId(prev.emps);
  const nextEmps = byId(next.emps);
  const newEmps = next.emps.filter((e) => !prevEmps.has(e.id));
  if (newEmps.length) ops.push({ kind: "insert", table: "kaden_appliances", rows: newEmps.map((e) => applianceRow(homeId, e)) });
  for (const e of next.emps) {
    const p = prevEmps.get(e.id);
    if (!p) continue;
    if (p.year !== e.year || p.usage !== e.usage || p.room !== e.room || p.status !== e.status || p.since !== e.since) {
      ops.push({ kind: "update", table: "kaden_appliances", match: { id: e.id }, values: { year: e.year, usage: e.usage, room: e.room, status: e.status, since: e.since } });
    }
  }

  // きろく: 足すか消すだけ
  const prevReports = byId(prev.reports);
  const nextReports = byId(next.reports);
  for (const r of prev.reports) if (!nextReports.has(r.id)) ops.push({ kind: "delete", table: "kaden_reports", match: { id: r.id } });
  const newReports = next.reports.filter((r) => !prevReports.has(r.id));
  if (newReports.length) ops.push({ kind: "insert", table: "kaden_reports", rows: newReports.map((r) => reportRow(homeId, r)) });

  // できごと: 足す・pick を直す・消す
  const prevInc = byId(prev.incidents);
  const nextInc = byId(next.incidents);
  for (const i of prev.incidents) if (!nextInc.has(i.id)) ops.push({ kind: "delete", table: "kaden_incidents", match: { id: i.id } });
  const newInc = next.incidents.filter((i) => !prevInc.has(i.id));
  if (newInc.length) ops.push({ kind: "insert", table: "kaden_incidents", rows: newInc.map((i) => incidentRow(homeId, i)) });
  for (const i of next.incidents) {
    const p = prevInc.get(i.id);
    if (p && p.pick !== i.pick) ops.push({ kind: "update", table: "kaden_incidents", match: { id: i.id }, values: { pick: i.pick } });
  }

  // 家族旅行
  const prevHol = byId(prev.holidays);
  const nextHol = byId(next.holidays);
  for (const h of prev.holidays) if (!nextHol.has(h.id)) ops.push({ kind: "delete", table: "kaden_holidays", match: { id: h.id } });
  const newHol = next.holidays.filter((h) => !prevHol.has(h.id));
  if (newHol.length) ops.push({ kind: "insert", table: "kaden_holidays", rows: newHol.map((h) => holidayRow(homeId, h)) });

  // ありがとう
  for (const m of Object.keys(prev.thanks)) if (!next.thanks[m]) ops.push({ kind: "delete", table: "kaden_thanks", match: { home_id: homeId, month: m } });
  const newThanks = Object.keys(next.thanks).filter((m) => !prev.thanks[m]);
  if (newThanks.length) ops.push({ kind: "insert", table: "kaden_thanks", rows: newThanks.map((m) => thanksRow(homeId, m)) });

  // お手入れ
  for (const k of Object.keys(prev.care)) {
    if (next.care[k] !== undefined) continue;
    const row = careRow(homeId, k, "");
    ops.push({ kind: "delete", table: "kaden_care", match: { appliance_id: row.appliance_id, care_key: row.care_key } });
  }
  const newCare: Record<string, unknown>[] = [];
  for (const [k, v] of Object.entries(next.care)) {
    const before = prev.care[k];
    if (before === v) continue;
    const row = careRow(homeId, k, v);
    if (before === undefined) newCare.push(row);
    else ops.push({ kind: "update", table: "kaden_care", match: { appliance_id: row.appliance_id, care_key: row.care_key }, values: { last_done: v } });
  }
  if (newCare.length) ops.push({ kind: "insert", table: "kaden_care", rows: newCare });

  // 家電を消すのは最後(家電の下の行は、外部キーで一緒に消える)
  for (const e of prev.emps) if (!nextEmps.has(e.id)) ops.push({ kind: "delete", table: "kaden_appliances", match: { id: e.id } });
  return ops;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (s: string, n: number, fallback: string) => {
  const t = s.trim().slice(0, n);
  return /\S/.test(t) ? t : fallback;
};

/**
 * サーバーへ新しく送る状態に整える(端末の記録の取り込み・はじめる・読み込み)。
 * - ID を UUID に付け替える(v0.1 は短い ID だった)。家電を指す行・お手入れのキーも一緒に付け替える。
 * - サーバーの制約に合わない行は捨てる(知らない家電・できごと、指す家電の無い行)、合わない値は直す(使っている家電の日付など)。
 */
export function prepareForServer(s: KadenState, newId: () => string): KadenState {
  const ids = new Map<string, string>();
  const mapId = (old: string) => {
    let v = ids.get(old);
    if (!v) {
      v = UUID_RE.test(old) ? old : newId();
      ids.set(old, v);
    }
    return v;
  };
  // 家電以外の行の ID(ほかから指されない)。UUID ならそのまま、そうでなければ新しく決める。
  const keepOrNew = (old: string) => (UUID_RE.test(old) ? old : newId());
  const emps = s.emps
    .filter((e) => isCatalogKey(e.key))
    .map((e, i): Emp => ({
      ...e,
      id: mapId(e.id),
      no: Math.min(9999, Math.max(1, Math.round(e.no) || i + 1)),
      since: e.status === "active" ? null : (e.since ?? null),
    }))
    // 使っていない家電に日付が無いときは、使っている扱いに戻す(サーバーの制約: 状態と日付はそろう)
    .map((e): Emp => (e.status !== "active" && !e.since ? { ...e, status: "active" } : e));
  const empIds = new Set(emps.map((e) => e.id));
  const ref = (old: string) => ids.get(old);
  const reports = s.reports.flatMap((r): Report[] => {
    const emp = ref(r.emp);
    if (!emp || !empIds.has(emp)) return [];
    if (r.kind === "tattle" && !r.tk) return [];
    const base = { id: keepOrNew(r.id), emp, date: r.date, kind: r.kind };
    return [r.kind === "tattle" ? { ...base, tk: r.tk } : base];
  });
  const incidents = s.incidents.flatMap((i): Incident[] => {
    const emp = ref(i.emp);
    if (!emp || !empIds.has(emp) || !isIncidentKey(i.tpl)) return [];
    return [{ ...i, id: keepOrNew(i.id), emp }];
  });
  const holidays = s.holidays.map((h): Holiday => ({ ...h, id: keepOrNew(h.id) }));
  const care: Record<string, string> = {};
  for (const [k, v] of Object.entries(s.care)) {
    const [oldEmp = "", careKey = ""] = k.split(":");
    const emp = ref(oldEmp);
    if (!emp || !empIds.has(emp)) continue;
    const e = emps.find((x) => x.id === emp);
    if (!e || !CATALOG[e.key].care.some((t) => t.k === careKey)) continue;
    care[`${emp}:${careKey}`] = v;
  }
  return {
    v: 2,
    sample: false,
    company: {
      name: clip(s.company.name, 20, "わが家"),
      president: clip(s.company.president, 20, "わたし"),
      family: Math.min(8, Math.max(1, Math.round(s.company.family) || 4)),
      wage: Math.min(100000, Math.max(0, Math.round(s.company.wage) || 0)),
    },
    emps,
    reports,
    incidents,
    holidays,
    thanks: { ...s.thanks },
    care,
  };
}

/** 空の家(サーバーへ送る前の比較の起点)。 */
export function emptyLike(s: KadenState): KadenState {
  return { ...s, emps: [], reports: [], incidents: [], holidays: [], thanks: {}, care: {} };
}
