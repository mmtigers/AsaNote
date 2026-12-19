import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { isCatalogKey, isEventKind } from "@/lib/catalog";
import type { Emp, KadenState } from "@/lib/state";
import { diffState, emptyLike, type Op } from "@/lib/sync";
import { removePhotoFiles } from "./photos";

// 家と、その下の行の読み書き(docs/SPEC.md v0.3)。見られる・直せる範囲はサーバー(RLS)が決める。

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
  // できごと・写真は増え続けるので、1回に返る行数の上限を超えても欠けないよう、ページに分けて全部読む(#490)。
  const [apps, events, photos] = await Promise.all([
    supabase.from("kaden_appliances").select("id, no, kind, name, maker, model, year, usage, room").eq("home_id", id).order("no"),
    fetchAllRows(() => supabase.from("kaden_events").select("id, appliance_id, kind, date, memo, amount, shop, care_key, warranty_until").eq("home_id", id), {
      order: [{ column: "created_at" }],
    }),
    fetchAllRows(() => supabase.from("kaden_event_photos").select("id, event_id, path").eq("home_id", id), { order: [{ column: "created_at" }] }),
  ]);
  const emps: Emp[] = check(apps).flatMap((a): Emp[] =>
    isCatalogKey(a.kind)
      ? [{ id: a.id, no: a.no, key: a.kind, name: a.name, maker: a.maker, model: a.model, year: a.year, usage: a.usage as Emp["usage"], room: a.room as Emp["room"] }]
      : [],
  );
  const state: KadenState = {
    v: 3,
    company: { name: home.name, president: home.president, family: home.family, wage: home.wage },
    emps,
    events: events.flatMap((e) =>
      isEventKind(e.kind)
        ? [{ id: e.id, emp: e.appliance_id, kind: e.kind, date: e.date, memo: e.memo, amount: e.amount, shop: e.shop, careKey: e.care_key, warrantyUntil: e.warranty_until }]
        : [],
    ),
    photos: photos.map((p) => ({ id: p.id, event: p.event_id, path: p.path })),
  };
  return { homeId: id, state };
}

/** 変更を順にサーバーへ送る。途中で失敗したら、そこで止めて例外を投げる(呼び出し元が読み直す)。 */
export async function applyOps(homeId: string, ops: readonly Op[]): Promise<void> {
  const supabase = getSupabaseClient();
  for (const op of ops) {
    if (op.kind === "removeFiles") {
      // 実体が消せなくても、行の削除は続ける(家族が送った写真など、権限が無いものは残る)。
      await removePhotoFiles(op.paths).catch((e: unknown) => console.warn("写真の実体を消せませんでした", e));
      continue;
    }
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
