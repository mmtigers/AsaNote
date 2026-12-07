// 端末に保存する状態の形と、それを変える純粋な関数(docs/SPEC.md §9.3)。
// はたらき時間・札・ありがとうの金額・役職は保存せず、毎回ここから計算する(work.ts など)。

import { CATALOG, isCatalogKey, isIncidentKey, type CatalogKey, type IncidentKey, type Pick, type Room, type Usage } from "./catalog";
import { addDays, ds } from "./dates";

export type Status = "active" | "hospital" | "storage" | "retired";
export type ReportKind = "extra" | "off" | "tattle";

export interface Company {
  /** おうちの名前(〇〇家)。 */
  name: string;
  /** 利用者の名前(裏では社長)。 */
  president: string;
  family: number;
  /** 家事の時給(円)。 */
  wage: number;
}

export interface Emp {
  id: string;
  /** 登録順の番号(社員証の No.)。 */
  no: number;
  key: CatalogKey;
  /** うちに来た年(西暦)。 */
  year: number;
  usage: Usage;
  room: Room;
  status: Status;
  /** status になった日(YYYY-MM-DD)。使っているときは null。 */
  since: string | null;
}

export interface Report {
  id: string;
  emp: string;
  date: string;
  kind: ReportKind;
  /** kind が tattle のとき、記録の種類(catalog の Tattle.k)。 */
  tk?: string;
}

export interface Incident {
  id: string;
  tpl: IncidentKey;
  emp: string;
  date: string;
  pick: Pick | null;
}

export interface Holiday {
  id: string;
  from: string;
  to: string;
}

export interface KadenState {
  v: 2;
  /** 見本の家を表示しているか。 */
  sample: boolean;
  company: Company;
  emps: Emp[];
  reports: Report[];
  incidents: Incident[];
  holidays: Holiday[];
  /** "YYYY-MM" → その月に「ありがとう」を伝えた。 */
  thanks: Record<string, true>;
  /** "<家電id>:<お手入れのキー>" → 最後にやった日。 */
  care: Record<string, string>;
}

export type IdGen = () => string;
// サーバー(kaden_ 表)の ID は UUID。端末で決めて送る(再試行しても同じ行になる)。
export const randomId: IdGen = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

const DEFAULT_WAGE = 1100;

/** 初めて開いたときに出す見本の家(山田家)。 */
export function sampleState(today: Date, id: IdGen = randomId): KadenState {
  const y = today.getFullYear();
  const mk = (key: CatalogKey, ago: number, usage: Usage = "normal"): Emp => ({
    id: id(), no: 0, key, year: y - ago, usage, room: CATALOG[key].room, status: "active", since: null,
  });
  const emps = [
    mk("fridge", 7), mk("router", 4), mk("aircon", 5, "high"), mk("washer", 8), mk("dishwasher", 3), mk("robot", 2),
    mk("rice", 6), mk("microwave", 9), mk("tv", 7), mk("sofa", 10), mk("vacuum", 4, "low"), mk("fan", 11),
  ];
  emps.forEach((e, i) => (e.no = i + 1));
  const by = (k: CatalogKey) => emps.find((e) => e.key === k)!.id;
  const todayS = ds(today);
  const ago = (n: number) => ds(addDays(today, -n));
  return {
    v: 2,
    sample: true,
    company: { name: "山田家", president: "山田", family: 4, wage: DEFAULT_WAGE },
    emps,
    reports: [
      { id: id(), emp: by("aircon"), date: ago(1), kind: "extra" },
      { id: id(), emp: by("washer"), date: todayS, kind: "extra" },
      { id: id(), emp: by("fridge"), date: todayS, kind: "tattle", tk: "fridge_door" },
    ],
    incidents: [{ id: id(), tpl: "door", emp: by("fridge"), date: todayS, pick: null }],
    holidays: [],
    thanks: {},
    care: {
      [`${by("aircon")}:filter`]: ago(75),
      [`${by("washer")}:tub`]: ago(26),
      [`${by("dishwasher")}:filter`]: todayS,
      [`${by("robot")}:brush`]: ago(3),
      [`${by("rice")}:lid`]: ago(9),
    },
  };
}

/** 「うちの家で始める」で作る、空の状態。 */
export function startState(input: { surname: string; family: number; picks: { key: CatalogKey; year: number }[] }, id: IdGen = randomId): KadenState {
  return {
    v: 2,
    sample: false,
    company: { name: `${input.surname}家`, president: input.surname, family: input.family, wage: DEFAULT_WAGE },
    emps: input.picks.map((p, i) => ({ id: id(), no: i + 1, key: p.key, year: p.year, usage: "normal", room: CATALOG[p.key].room, status: "active", since: null })),
    reports: [],
    incidents: [],
    holidays: [],
    thanks: {},
    care: {},
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string => typeof v === "string" && DATE_RE.test(v);
const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v : fallback);
const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback;

/**
 * 保存されていた文字列(または読み込んだ書き出しデータ)を状態にする。
 * 形がおかしい行は捨て、全体が読めなければ null を返す(呼び出し元は見本の家を出す)。
 * プロトタイプ(v1: 家電人事部)の形も読める。
 */
export function parseState(raw: string | null): KadenState | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data) || !Array.isArray(data.emps) || (data.v !== 1 && data.v !== 2)) return null;
  const co = isObj(data.company) ? data.company : {};
  const emps: Emp[] = [];
  for (const e of data.emps) {
    if (!isObj(e) || typeof e.id !== "string" || !isCatalogKey(e.key)) continue;
    const status: Status = e.status === "hospital" || e.status === "storage" || e.status === "retired" ? e.status : "active";
    emps.push({
      id: e.id,
      no: num(e.no, emps.length + 1, 0, 1e6),
      key: e.key,
      year: num(e.year, new Date().getFullYear(), 1900, 2200),
      usage: e.usage === "low" || e.usage === "high" ? e.usage : "normal",
      room: typeof e.room === "string" && e.room in CATALOG_ROOMS ? (e.room as Room) : CATALOG[e.key].room,
      status,
      since: isDate(e.since) ? e.since : null,
    });
  }
  const ids = new Set(emps.map((e) => e.id));
  const reports: Report[] = (Array.isArray(data.reports) ? data.reports : []).flatMap((r): Report[] => {
    if (!isObj(r) || typeof r.id !== "string" || typeof r.emp !== "string" || !isDate(r.date)) return [];
    if (r.kind !== "extra" && r.kind !== "off" && r.kind !== "tattle") return [];
    return [{ id: r.id, emp: r.emp, date: r.date, kind: r.kind, ...(typeof r.tk === "string" ? { tk: r.tk } : {}) }];
  });
  const incidents: Incident[] = (Array.isArray(data.incidents) ? data.incidents : []).flatMap((i): Incident[] => {
    if (!isObj(i) || typeof i.id !== "string" || typeof i.emp !== "string" || !isDate(i.date) || !isIncidentKey(i.tpl)) return [];
    const pick = i.pick === 0 || i.pick === 1 || i.pick === 2 || i.pick === 3 ? i.pick : null;
    return [{ id: i.id, tpl: i.tpl, emp: i.emp, date: i.date, pick }];
  });
  const holidays: Holiday[] = (Array.isArray(data.holidays) ? data.holidays : []).flatMap((h): Holiday[] =>
    isObj(h) && isDate(h.from) && isDate(h.to) && h.from <= h.to ? [{ id: str(h.id, randomId()), from: h.from, to: h.to }] : [],
  );
  const thanks: Record<string, true> = {};
  if (isObj(data.thanks)) for (const [k, v] of Object.entries(data.thanks)) if (v === true && /^\d{4}-\d{2}$/.test(k)) thanks[k] = true;
  const care: Record<string, string> = {};
  if (isObj(data.care)) for (const [k, v] of Object.entries(data.care)) if (isDate(v) && ids.has(k.split(":")[0] ?? "")) care[k] = v;
  return {
    v: 2,
    sample: data.sample === true,
    company: {
      name: str(co.name, "わが家"),
      president: str(co.president, "わたし"),
      family: Math.round(num(co.family, 4, 1, 8)),
      wage: Math.round(num(co.wage, DEFAULT_WAGE, 0, 100000)),
    },
    emps,
    reports,
    incidents,
    holidays,
    thanks,
    care,
  };
}

const CATALOG_ROOMS: Record<Room, true> = { kitchen: true, living: true, bath: true, bedroom: true, net: true };

// ---- 操作(状態を変えずに、新しい状態を返す) ----

export interface RecordResult {
  state: KadenState;
  /** この記録でできごとが起きたか。 */
  incident: Incident | null;
}

/**
 * きょうの記録を足す。「がんばった」と「おやすみ」は同じ日に両方は持たない(後から押したほうが残る)。
 * 「ちょっと困った」のうち種のあるものは、同じ家電・同じ種で30日以内に起きていなければ、できごとを起こす。
 */
export function addReport(s: KadenState, empId: string, kind: ReportKind, today: Date, tk?: string, id: IdGen = randomId): RecordResult {
  const date = ds(today);
  let reports = s.reports;
  if (kind === "off") reports = reports.filter((r) => !(r.emp === empId && r.date === date && r.kind === "extra"));
  if (kind === "extra") reports = reports.filter((r) => !(r.emp === empId && r.date === date && r.kind === "off"));
  reports = [...reports, { id: id(), emp: empId, date, kind, ...(tk ? { tk } : {}) }];
  let incident: Incident | null = null;
  const emp = s.emps.find((e) => e.id === empId);
  if (kind === "tattle" && emp) {
    const tat = CATALOG[emp.key].tattles.find((x) => x.k === tk);
    const since = ds(addDays(today, -30));
    if (tat && !tat.good && "inc" in tat && tat.inc) {
      const tpl = tat.inc;
      if (!s.incidents.some((i) => i.tpl === tpl && i.emp === empId && i.date >= since)) {
        incident = { id: id(), tpl, emp: empId, date, pick: null };
      }
    }
  }
  return { state: { ...s, reports, incidents: incident ? [...s.incidents, incident] : s.incidents }, incident };
}

export function decideIncident(s: KadenState, incidentId: string, pick: Pick): KadenState {
  return { ...s, incidents: s.incidents.map((i) => (i.id === incidentId ? { ...i, pick } : i)) };
}

export function markCare(s: KadenState, empId: string, careKey: string, today: Date): KadenState {
  return { ...s, care: { ...s.care, [`${empId}:${careKey}`]: ds(today) } };
}

export function hire(s: KadenState, input: { key: CatalogKey; year: number; usage: Usage; room: Room }, id: IdGen = randomId): { state: KadenState; emp: Emp } {
  const emp: Emp = { id: id(), no: s.emps.reduce((m, e) => Math.max(m, e.no), 0) + 1, ...input, status: "active", since: null };
  return { state: { ...s, emps: [...s.emps, emp] }, emp };
}

export function setStatus(s: KadenState, empId: string, status: Status, today: Date): KadenState {
  return {
    ...s,
    emps: s.emps.map((e) => (e.id === empId ? { ...e, status, since: status === "active" ? null : ds(today) } : e)),
  };
}

export function updateCompany(s: KadenState, patch: Partial<Company>): KadenState {
  return { ...s, company: { ...s.company, ...patch } };
}

export function addHoliday(s: KadenState, from: string, to: string, id: IdGen = randomId): KadenState {
  return { ...s, holidays: [...s.holidays, { id: id(), from, to }] };
}

export function markThanks(s: KadenState, today: Date): KadenState {
  return { ...s, thanks: { ...s.thanks, [ds(today).slice(0, 7)]: true } };
}
