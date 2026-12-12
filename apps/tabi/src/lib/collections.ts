// コレクション(決まった枠の一覧)の一致・進み具合(docs/SPEC.md §6)。
import collectionsJson from "../data/collections.json";
import type { Place } from "./types";
import { visitedPlaces } from "./places";
import { regionIndexOfPref, REGIONS } from "@note/core/map/japan";

/** [項目の名前, 都道府県, 場所の名前に含まれることば] */
export type CollectionItem = readonly [name: string, pref: string, keyword: string];

export type Collection = { id: string; name: string; icon: string; items: readonly CollectionItem[] };

const SA: Collection = { id: "sa", name: "サービスエリア", icon: "🛣️", items: collectionsJson.sa as unknown as CollectionItem[] };
const FACTORY: Collection = { id: "factory", name: "工場見学", icon: "🏭", items: collectionsJson.fac as unknown as CollectionItem[] };

export const COLLECTIONS: readonly Collection[] = [SA, FACTORY];

/** 項目に当たる、行った場所(都道府県が同じで、名前に項目のことばを含む)。 */
export function matchItem(item: CollectionItem, places: Place[]): Place | null {
  const [, pref, keyword] = item;
  for (const p of visitedPlaces(places)) {
    if (p.country === "JP" && p.pref === pref && p.name.includes(keyword)) return p;
  }
  return null;
}

export type Progress = { done: number; total: number };

export function collectionProgress(c: Collection, places: Place[], items: readonly CollectionItem[] = c.items): Progress {
  return { done: items.filter((it) => matchItem(it, places)).length, total: items.length };
}

/** 地方ごとの項目(REGIONS の並び)。 */
export function itemsByRegion(c: Collection): CollectionItem[][] {
  const out: CollectionItem[][] = REGIONS.map(() => []);
  for (const it of c.items) {
    const r = regionIndexOfPref(it[1]);
    if (r >= 0) out[r]?.push(it);
  }
  return out;
}

/** 都道府県ごとの項目(県番号の順)。 */
export function itemsByPref(items: readonly CollectionItem[]): { pref: string; items: CollectionItem[] }[] {
  const m = new Map<string, CollectionItem[]>();
  for (const it of items) m.set(it[1], [...(m.get(it[1]) ?? []), it]);
  return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([pref, items]) => ({ pref, items }));
}

/** 都道府県の小さい区切りを、1つ全部埋めた数(称号「コレクター」に使う)。 */
export function completedPrefGroups(places: Place[]): number {
  let n = 0;
  for (const c of COLLECTIONS)
    for (const g of itemsByPref(c.items)) if (g.items.every((it) => matchItem(it, places))) n++;
  return n;
}

/** 保存で新しく当たった枠(保存した場所が当たる項目)。 */
export function itemsHitBy(place: Pick<Place, "pref" | "name" | "country">): { collection: Collection; item: CollectionItem }[] {
  if (place.country !== "JP" || !place.pref) return [];
  return COLLECTIONS.flatMap((collection) =>
    collection.items.filter((it) => it[1] === place.pref && place.name.includes(it[2])).map((item) => ({ collection, item })),
  );
}
