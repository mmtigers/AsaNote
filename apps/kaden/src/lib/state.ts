// 端末・画面で持つ状態の形と、それを変える純粋な関数(docs/SPEC.md v0.3)。
// 家電の「いま」(使用中・故障中・手放した)・年数・前回のお手入れ・はたらき時間は保存せず、できごとから毎回計算する(events.ts / work.ts)。

import { CATALOG, isCatalogKey, isEventKind, type CatalogKey, type EventKind, type Room, type Usage } from "./catalog";
import { AMOUNT, APPLIANCE_YEAR, EVENT_DATE, WARRANTY_DATE, inDateRange, rangeLabel } from "./limits";

export interface Company {
  /** おうちの名前(〇〇家)。 */
  name: string;
  /** 利用者の名前(裏では社長)。 */
  president: string;
  family: number;
  /** 家事の時給(円)。v0.3 の画面では使わないが、サーバーの列は残す。 */
  wage: number;
}

export interface Emp {
  id: string;
  /** 登録順の番号。 */
  no: number;
  key: CatalogKey;
  /** 呼び名(「リビングのエアコン」など)。なければカタログの名前。 */
  name: string | null;
  maker: string | null;
  model: string | null;
  /** うちに来た年(西暦)。「買った」のできごとがあれば、そちらを優先する。 */
  year: number;
  usage: Usage;
  room: Room;
}

export interface KadenEvent {
  id: string;
  emp: string;
  kind: EventKind;
  /** YYYY-MM-DD */
  date: string;
  memo: string | null;
  /** 円(買った・なおしたのときだけ) */
  amount: number | null;
  shop: string | null;
  /** お手入れの項目(catalog の CareTask.k)。お手入れのときだけ。 */
  careKey: string | null;
  /** 保証の期限(買ったのときだけ) */
  warrantyUntil: string | null;
}

export interface EventPhoto {
  id: string;
  event: string;
  /** Storage 上の場所 `<送った人の id>/<できごとの id>/<写真の id>.jpg` */
  path: string;
}

export interface KadenState {
  v: 3;
  company: Company;
  emps: Emp[];
  events: KadenEvent[];
  photos: EventPhoto[];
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

/** 「うちの家で始める」で作る状態。 */
export function startState(input: { surname: string; family: number; picks: { key: CatalogKey; year: number }[] }, id: IdGen = randomId): KadenState {
  return {
    v: 3,
    company: { name: `${input.surname}家`, president: input.surname, family: input.family, wage: DEFAULT_WAGE },
    emps: input.picks.map((p, i) => ({
      id: id(), no: i + 1, key: p.key, name: null, maker: null, model: null, year: p.year, usage: "normal", room: CATALOG[p.key].room,
    })),
    events: [],
    photos: [],
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string => typeof v === "string" && DATE_RE.test(v);
const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v : fallback);
const optStr = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
const ROOM_KEYS: Record<Room, true> = { kitchen: true, living: true, bath: true, bedroom: true, net: true };

export type ParseResult = { ok: true; state: KadenState } | { ok: false; reason: string };

/** 読めない文字・知らない形のときの知らせ。 */
export const UNREADABLE = "読み込めませんでした。全部コピーされているか確かめてください";

/**
 * 保存されていた文字列(または読み込んだ書き出しデータ)を状態にする。形が読めなければ null。
 * サーバーが受け付けない日付のできごとがあるときも null(理由を知りたいときは parseStateChecked)。
 */
export function parseState(raw: string | null): KadenState | null {
  const r = parseStateChecked(raw);
  return r.ok ? r.state : null;
}

/**
 * 保存されていた文字列(または読み込んだ書き出しデータ)を状態にする。
 * v0.1・v0.2(日々のきろく)の形も読める。そのときは家電だけを取り込む(きろく・できごと・ありがとうは引き継がない)。
 * 形がおかしい行は捨てる。全体が読めないときと、サーバーが受け付けない日付(limits.ts。#482)のできごとが
 * あるときは、理由をつけて止める(読み込みの途中で書き込みが失敗しないように、送る前に止める)。
 */
export function parseStateChecked(raw: string | null): ParseResult {
  const unreadable: ParseResult = { ok: false, reason: UNREADABLE };
  if (!raw) return unreadable;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return unreadable;
  }
  if (!isObj(data) || !Array.isArray(data.emps) || (data.v !== 1 && data.v !== 2 && data.v !== 3)) return unreadable;
  const co = isObj(data.company) ? data.company : {};
  const emps: Emp[] = [];
  for (const e of data.emps) {
    if (!isObj(e) || typeof e.id !== "string" || !isCatalogKey(e.key)) continue;
    // v0.2 までは「買い替えた」家電(status: retired)が残っていた。いまの家には入れない。
    if (e.status === "retired") continue;
    emps.push({
      id: e.id,
      no: num(e.no, emps.length + 1, 0, 1e6),
      key: e.key,
      name: optStr(e.name, 20),
      maker: optStr(e.maker, 40),
      model: optStr(e.model, 40),
      year: Math.round(num(e.year, new Date().getFullYear(), APPLIANCE_YEAR.min, APPLIANCE_YEAR.max)),
      usage: e.usage === "low" || e.usage === "high" ? e.usage : "normal",
      room: typeof e.room === "string" && e.room in ROOM_KEYS ? (e.room as Room) : CATALOG[e.key].room,
    });
  }
  const ids = new Set(emps.map((e) => e.id));
  const events: KadenEvent[] = [];
  if (data.v === 3 && Array.isArray(data.events)) {
    for (const ev of data.events) {
      if (!isObj(ev) || typeof ev.id !== "string" || typeof ev.emp !== "string" || !ids.has(ev.emp) || !isDate(ev.date) || !isEventKind(ev.kind)) continue;
      if (!inDateRange(ev.date, EVENT_DATE)) {
        return { ok: false, reason: `日付が「${ev.date}」のできごとがあり、読み込めません。日付は${rangeLabel(EVENT_DATE)}の間にしてください` };
      }
      const warranty = ev.kind === "bought" && isDate(ev.warrantyUntil) ? ev.warrantyUntil : null;
      if (warranty !== null && !inDateRange(warranty, WARRANTY_DATE)) {
        return { ok: false, reason: `保証の期限が「${warranty}」のできごとがあり、読み込めません。保証の期限は${rangeLabel(WARRANTY_DATE)}の間にしてください` };
      }
      events.push({
        id: ev.id,
        emp: ev.emp,
        kind: ev.kind,
        date: ev.date,
        memo: optStr(ev.memo, 500),
        amount: ev.kind === "bought" || ev.kind === "repaired" ? (typeof ev.amount === "number" && Math.round(ev.amount) >= AMOUNT.min && Math.round(ev.amount) <= AMOUNT.max ? Math.round(ev.amount) : null) : null,
        shop: optStr(ev.shop, 40),
        careKey: ev.kind === "care" && typeof ev.careKey === "string" && /^[a-z_]{2,30}$/.test(ev.careKey) ? ev.careKey : null,
        warrantyUntil: warranty,
      });
    }
  }
  const state: KadenState = {
    v: 3,
    company: {
      name: str(co.name, "わが家"),
      president: str(co.president, "わたし"),
      family: Math.round(num(co.family, 4, 1, 8)),
      wage: Math.round(num(co.wage, DEFAULT_WAGE, 0, 100000)),
    },
    emps,
    events,
    photos: [],
  };
  return { ok: true, state };
}

// ---- 操作(状態を変えずに、新しい状態を返す) ----

export function addEmp(s: KadenState, input: { key: CatalogKey; year: number; usage: Usage; room: Room; name?: string | null; maker?: string | null; model?: string | null }, id: IdGen = randomId): { state: KadenState; emp: Emp } {
  const emp: Emp = {
    id: id(),
    no: s.emps.reduce((m, e) => Math.max(m, e.no), 0) + 1,
    key: input.key,
    name: input.name?.trim() || null,
    maker: input.maker?.trim() || null,
    model: input.model?.trim() || null,
    year: input.year,
    usage: input.usage,
    room: input.room,
  };
  return { state: { ...s, emps: [...s.emps, emp] }, emp };
}

export function editEmp(s: KadenState, empId: string, patch: Partial<Pick<Emp, "name" | "maker" | "model" | "year" | "usage" | "room">>): KadenState {
  return { ...s, emps: s.emps.map((e) => (e.id === empId ? { ...e, ...patch } : e)) };
}

export function removeEmp(s: KadenState, empId: string): KadenState {
  const evIds = new Set(s.events.filter((e) => e.emp === empId).map((e) => e.id));
  return {
    ...s,
    emps: s.emps.filter((e) => e.id !== empId),
    events: s.events.filter((e) => e.emp !== empId),
    photos: s.photos.filter((p) => !evIds.has(p.event)),
  };
}

export type NewEvent = Omit<KadenEvent, "id">;

export function addEvent(s: KadenState, input: NewEvent, id: IdGen = randomId): { state: KadenState; event: KadenEvent } {
  const event: KadenEvent = { id: id(), ...input };
  return { state: { ...s, events: [...s.events, event] }, event };
}

export function editEvent(s: KadenState, eventId: string, patch: Partial<Pick<KadenEvent, "date" | "memo" | "amount" | "shop" | "careKey" | "warrantyUntil">>): KadenState {
  return { ...s, events: s.events.map((e) => (e.id === eventId ? { ...e, ...patch } : e)) };
}

export function removeEvent(s: KadenState, eventId: string): KadenState {
  return { ...s, events: s.events.filter((e) => e.id !== eventId), photos: s.photos.filter((p) => p.event !== eventId) };
}

export function addPhoto(s: KadenState, photo: EventPhoto): KadenState {
  return { ...s, photos: [...s.photos, photo] };
}

export function removePhoto(s: KadenState, photoId: string): KadenState {
  return { ...s, photos: s.photos.filter((p) => p.id !== photoId) };
}

export function updateCompany(s: KadenState, patch: Partial<Company>): KadenState {
  return { ...s, company: { ...s.company, ...patch } };
}
