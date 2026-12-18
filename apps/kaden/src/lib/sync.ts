// 画面の状態(KadenState)とサーバーの行の受け渡し(docs/SPEC.md v0.3)。サーバーには触れない純粋な関数だけを置く。
//
// - diffState: 操作の前後の状態を比べて、サーバーへ送る変更(行の追加・更新・削除)を作る。
// - prepareForServer: 端末の記録(v0.1・v0.2)や書き出したデータを、サーバーの制約に合う形に整える(ID を UUID に付け替える等)。

import { isCatalogKey, isEventKind } from "./catalog";
import type { Emp, EventPhoto, KadenEvent, KadenState } from "./state";

export type Table = "kaden_appliances" | "kaden_events" | "kaden_event_photos";

export type Op =
  | { kind: "updateHome"; values: { name: string; president: string; family: number; wage: number } }
  | { kind: "insert"; table: Table; rows: Record<string, unknown>[] }
  | { kind: "update"; table: Table; match: Record<string, string>; values: Record<string, unknown> }
  | { kind: "delete"; table: Table; match: Record<string, string> }
  /** 写真の実体(Storage)を消す。行を消す前に置く(行が見えるうちなら、家族が送った写真も消せる)。 */
  | { kind: "removeFiles"; paths: string[] };

export const applianceRow = (homeId: string, e: Emp) => ({
  id: e.id,
  home_id: homeId,
  no: e.no,
  kind: e.key,
  name: e.name,
  maker: e.maker,
  model: e.model,
  year: e.year,
  usage: e.usage,
  room: e.room,
});

export const eventRow = (homeId: string, e: KadenEvent) => ({
  id: e.id,
  home_id: homeId,
  appliance_id: e.emp,
  kind: e.kind,
  date: e.date,
  memo: e.memo,
  amount: e.kind === "bought" || e.kind === "repaired" ? e.amount : null,
  shop: e.shop,
  care_key: e.kind === "care" ? e.careKey : null,
  warranty_until: e.kind === "bought" ? e.warrantyUntil : null,
});

export const photoRow = (homeId: string, p: EventPhoto) => ({ id: p.id, home_id: homeId, event_id: p.event, path: p.path });

function byId<T extends { id: string }>(list: readonly T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

/** 状態の変化を、サーバーへ送る変更にする。外部キーの順(家電→できごと→写真と足し、写真→できごと→家電と消す)に並べる。 */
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
    if (p.name !== e.name || p.maker !== e.maker || p.model !== e.model || p.year !== e.year || p.usage !== e.usage || p.room !== e.room) {
      ops.push({ kind: "update", table: "kaden_appliances", match: { id: e.id }, values: { name: e.name, maker: e.maker, model: e.model, year: e.year, usage: e.usage, room: e.room } });
    }
  }

  // できごと: 足す・中身を直す(種類・家電は直さない)
  const prevEv = byId(prev.events);
  const nextEv = byId(next.events);
  const newEv = next.events.filter((e) => !prevEv.has(e.id));
  if (newEv.length) ops.push({ kind: "insert", table: "kaden_events", rows: newEv.map((e) => eventRow(homeId, e)) });
  for (const e of next.events) {
    const p = prevEv.get(e.id);
    if (!p) continue;
    if (p.date !== e.date || p.memo !== e.memo || p.amount !== e.amount || p.shop !== e.shop || p.careKey !== e.careKey || p.warrantyUntil !== e.warrantyUntil) {
      const row = eventRow(homeId, e);
      ops.push({ kind: "update", table: "kaden_events", match: { id: e.id }, values: { date: row.date, memo: row.memo, amount: row.amount, shop: row.shop, care_key: row.care_key, warranty_until: row.warranty_until } });
    }
  }

  // 写真: 足す(実体は画面が先に送ってある)
  const prevPh = byId(prev.photos);
  const nextPh = byId(next.photos);
  const newPh = next.photos.filter((p) => !prevPh.has(p.id));
  if (newPh.length) ops.push({ kind: "insert", table: "kaden_event_photos", rows: newPh.map((p) => photoRow(homeId, p)) });

  // 消すもの: 写真の実体 → 写真の行 → できごと → 家電(下の行は外部キーで一緒に消えるが、実体は自分で消す)
  const gonePhotos = prev.photos.filter((p) => !nextPh.has(p.id));
  if (gonePhotos.length) ops.push({ kind: "removeFiles", paths: gonePhotos.map((p) => p.path) });
  for (const p of gonePhotos) if (nextEv.has(p.event)) ops.push({ kind: "delete", table: "kaden_event_photos", match: { id: p.id } });
  for (const e of prev.events) if (!nextEv.has(e.id)) ops.push({ kind: "delete", table: "kaden_events", match: { id: e.id } });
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
 * - ID を UUID に付け替える(v0.1 は短い ID だった)。家電を指すできごとも一緒に付け替える。
 * - サーバーの制約に合わない行は捨てる(知らない家電・できごと、指す家電の無い行)。写真は引き継がない(実体が無いため)。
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
  const emps = s.emps
    .filter((e) => isCatalogKey(e.key))
    .map((e, i): Emp => ({
      ...e,
      id: mapId(e.id),
      no: Math.min(9999, Math.max(1, Math.round(e.no) || i + 1)),
      name: e.name ? e.name.trim().slice(0, 20) || null : null,
      maker: e.maker ? e.maker.trim().slice(0, 40) || null : null,
      model: e.model ? e.model.trim().slice(0, 40) || null : null,
    }));
  const empIds = new Set(emps.map((e) => e.id));
  const events = s.events.flatMap((ev): KadenEvent[] => {
    const emp = ids.get(ev.emp);
    if (!emp || !empIds.has(emp) || !isEventKind(ev.kind)) return [];
    return [{ ...ev, id: UUID_RE.test(ev.id) ? ev.id : newId(), emp }];
  });
  return {
    v: 3,
    company: {
      name: clip(s.company.name, 20, "わが家"),
      president: clip(s.company.president, 20, "わたし"),
      family: Math.min(8, Math.max(1, Math.round(s.company.family) || 4)),
      wage: Math.min(100000, Math.max(0, Math.round(s.company.wage) || 0)),
    },
    emps,
    events,
    photos: [],
  };
}

/** 空の家(サーバーへ送る前の比較の起点)。 */
export function emptyLike(s: KadenState): KadenState {
  return { ...s, emps: [], events: [], photos: [] };
}
