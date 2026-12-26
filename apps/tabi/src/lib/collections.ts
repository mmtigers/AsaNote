// コレクション(決まった枠の一覧)の一致・進み具合(docs/SPEC.md §6)。
import collectionsJson from "../data/collections.json";
import type { Place } from "./types";
import { visitedPlaces } from "./places";
import { regionIndexOfPref, REGIONS } from "@note/core/map/japan";

/** [項目の名前, 都道府県, 場所の名前に含まれることば]。工場見学のことばは、「+」が全部含む、「|」がどれか。 */
export type CollectionItem = readonly [name: string, pref: string, keyword: string];

export type Collection = { id: string; name: string; icon: string; items: readonly CollectionItem[] };

const SA: Collection = { id: "sa", name: "サービスエリア", icon: "🛣️", items: collectionsJson.sa as unknown as CollectionItem[] };
const FACTORY: Collection = { id: "factory", name: "工場見学", icon: "🏭", items: collectionsJson.fac as unknown as CollectionItem[] };

export const COLLECTIONS: readonly Collection[] = [SA, FACTORY];

const squash = (s: string) => s.normalize("NFKC").replace(/\s/g, "").toUpperCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * SA・PA は、地名のすぐ後に「SA・PA・サービスエリア・パーキングエリア」が続くか、すぐ前に「EXPASA・NEOPASA」があるときだけ当てる。
 * 地名だけで当てると、「姫路市…星の子館」が姫路SAになる。
 */
function includesArea(name: string, keyword: string): boolean {
  const key = squash(keyword);
  // 1文字の地名(関・社など)は、ほかの漢字に続くとき(下関・神社)は当てない。「〜道」「〜線」の後は当てる。
  const head = key.length === 1 ? "(?<![^道線\\P{Script=Han}])" : "";
  const after = `${head}${escape(key)}(?:\\([^)]*\\))?(?:SA(?![A-Z])|PA(?![A-Z])|サービスエリア|パーキングエリア)`;
  return new RegExp(`${after}|(?:EXPASA|NEOPASA)${escape(key)}`, "u").test(squash(name));
}

/** 場所の名前が、項目に当たるか(都道府県は呼ぶ側で比べる)。 */
function nameHits(collection: Collection, [, pref, keyword]: CollectionItem, name: string): boolean {
  if (collection.id !== "sa") return keyword.split("|").some((words) => words.split("+").every((w) => name.includes(w)));
  if (!includesArea(name, keyword)) return false;
  // 「湾岸幕張PA」は「幕張PA」にしない: 同じ県の、より長い地名の枠に当たるなら、そちらだけ。
  return !collection.items.some((o) => o[1] === pref && o[2] !== keyword && o[2].endsWith(keyword) && includesArea(name, o[2]));
}

const collectionOf = (item: CollectionItem): Collection => (SA.items.includes(item) ? SA : FACTORY);

/** 項目に当たる、行った場所(都道府県が同じで、名前が項目に当たる)。 */
export function matchItem(item: CollectionItem, places: Place[]): Place | null {
  const [, pref] = item;
  const collection = collectionOf(item);
  for (const p of visitedPlaces(places)) {
    if (p.country === "JP" && p.pref === pref && nameHits(collection, item, p.name)) return p;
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
    collection.items.filter((it) => it[1] === place.pref && nameHits(collection, it, place.name)).map((item) => ({ collection, item })),
  );
}
