"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { isCatalogKey, isIncidentKey, type Pick } from "@/lib/catalog";
import type { Emp, KadenState } from "@/lib/state";
import { diffState, emptyLike, type Op } from "@/lib/sync";

// 家と、その下の行の読み書き(docs/SPEC.md §9.3)。見られる・直せる範囲はサーバー(RLS)が決める。

export interface LoadedHome {
  homeId: string;
  state: KadenState;
}

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/** 見える家のうち、いちばん先に作られた家を読む(SPEC §2)。無ければ null。 */
export async function loadHome(): Promise<LoadedHome | null> {
  const supabase = getSupabaseClient();
  const homes = check(
    await supabase.from("kaden_homes").select("id, name, president, family, wage").order("created_at").order("id").limit(1),
  );
  const home = homes?.[0];
  if (!home) return null;
  const id = home.id;
  const [apps, reports, incidents, holidays, thanks, care] = await Promise.all([
    supabase.from("kaden_appliances").select("id, no, kind, year, usage, room, status, since").eq("home_id", id).order("no"),
    supabase.from("kaden_reports").select("id, appliance_id, date, kind, tk").eq("home_id", id).order("created_at"),
    supabase.from("kaden_incidents").select("id, appliance_id, tpl, date, pick").eq("home_id", id).order("created_at"),
    supabase.from("kaden_holidays").select("id, from_date, to_date").eq("home_id", id).order("from_date"),
    supabase.from("kaden_thanks").select("month").eq("home_id", id),
    supabase.from("kaden_care").select("appliance_id, care_key, last_done").eq("home_id", id),
  ]);
  const emps: Emp[] = check(apps).flatMap((a): Emp[] =>
    isCatalogKey(a.kind)
      ? [
          {
            id: a.id,
            no: a.no,
            key: a.kind,
            year: a.year,
            usage: a.usage as Emp["usage"],
            room: a.room as Emp["room"],
            status: a.status as Emp["status"],
            since: a.since,
          },
        ]
      : [],
  );
  const state: KadenState = {
    v: 2,
    sample: false,
    company: { name: home.name, president: home.president, family: home.family, wage: home.wage },
    emps,
    reports: check(reports).map((r) => ({
      id: r.id,
      emp: r.appliance_id,
      date: r.date,
      kind: r.kind as "extra" | "off" | "tattle",
      ...(r.tk ? { tk: r.tk } : {}),
    })),
    incidents: check(incidents).flatMap((i) =>
      isIncidentKey(i.tpl) ? [{ id: i.id, emp: i.appliance_id, tpl: i.tpl, date: i.date, pick: (i.pick ?? null) as Pick | null }] : [],
    ),
    holidays: check(holidays).map((h) => ({ id: h.id, from: h.from_date, to: h.to_date })),
    thanks: Object.fromEntries(check(thanks).map((t) => [t.month, true as const])),
    care: Object.fromEntries(check(care).map((c) => [`${c.appliance_id}:${c.care_key}`, c.last_done])),
  };
  return { homeId: id, state };
}

/** 変更を順にサーバーへ送る。途中で失敗したら、そこで止めて例外を投げる(呼び出し元が読み直す)。 */
export async function applyOps(homeId: string, ops: readonly Op[]): Promise<void> {
  const supabase = getSupabaseClient();
  for (const op of ops) {
    if (op.kind === "updateHome") {
      const { error } = await supabase.from("kaden_homes").update(op.values).eq("id", homeId);
      if (error) throw error;
      continue;
    }
    // 表ごとの型は database.types.ts にあるが、表を変数で選ぶため、ここでは行を緩い型で渡す(値の形は sync.ts の行の関数が決める)。
    const table = supabase.from(op.table) as unknown as {
      insert(rows: Record<string, unknown>[]): PromiseLike<{ error: unknown }>;
      update(values: Record<string, unknown>): { match(m: Record<string, string>): PromiseLike<{ error: unknown }> };
      delete(): { match(m: Record<string, string>): PromiseLike<{ error: unknown }> };
    };
    const { error } =
      op.kind === "insert" ? await table.insert(op.rows) : op.kind === "update" ? await table.update(op.values).match(op.match) : await table.delete().match(op.match);
    if (error) throw error;
  }
}

/** 新しい家を作り、状態の中身をすべて送る。作った家の ID を返す。state は prepareForServer で整えたもの。 */
export async function createHome(state: KadenState, homeId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const c = state.company;
  const { error } = await supabase.from("kaden_homes").insert({ id: homeId, name: c.name, president: c.president, family: c.family, wage: c.wage });
  if (error) throw error;
  // 家の値は作ったときに入れたので、家の下の行だけを送る。
  await applyOps(homeId, diffState(homeId, { ...emptyLike(state), company: c }, state));
}

export async function deleteHome(homeId: string): Promise<void> {
  const { error } = await getSupabaseClient().from("kaden_homes").delete().eq("id", homeId);
  if (error) throw error;
}
