// 同じ場所かどうかの判定・名前の正規化・並び(docs/SPEC.md §6)。画面から切り離した純粋関数。
import type { Place, Visit } from "./types";

/** 全角英数・半角カナなどをそろえ、大文字小文字と空白を無視できる形にする。 */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s　・･·.\-‐ー−]/g, "");
}

type PlaceKey = Pick<Place, "name" | "country" | "pref" | "gPlaceId">;

/** 場所のIDが同じなら同じ場所。IDがないときは、名前を正規化して、都道府県(海外は国)も同じなら同じ場所。 */
export function isSamePlace(a: PlaceKey, b: PlaceKey): boolean {
  if (a.gPlaceId && b.gPlaceId) return a.gPlaceId === b.gPlaceId;
  if (normalizeName(a.name) !== normalizeName(b.name)) return false;
  if (a.country !== b.country) return false;
  return (a.pref ?? "") === (b.pref ?? "");
}

/**
 * 記録で入れた場所と同じ、登録済みの「行った」場所(#616)。場所のIDが同じか、IDのない場所なら名前(正規化)と都道府県(海外は国)が同じもの。
 * 行きたいの場所は対象にしない(行きたいからの記録は別の流れ)。
 */
export function findSamePlace(places: Place[], key: PlaceKey): Place | null {
  return places.find((p) => !p.wanted && isSamePlace(p, key)) ?? null;
}

/** 地図サービスの候補と同じ、登録済みの場所。「行った」を先に探し、なければ「行きたい」。 */
export function findRegisteredPlace(places: Place[], key: PlaceKey): Place | null {
  return findSamePlace(places, key) ?? places.find((p) => p.wanted && isSamePlace(p, key)) ?? null;
}

/** 登録の入力で出す、登録済みの場所の候補(名前の部分一致。前方一致を先に)。 */
export function suggestPlaces(places: Place[], input: string, limit = 5): Place[] {
  const q = normalizeName(input);
  if (!q) return [];
  const starts: Place[] = [];
  const contains: Place[] = [];
  for (const p of places) {
    if (p.wanted) continue;
    const n = normalizeName(p.name);
    if (n.startsWith(q)) starts.push(p);
    else if (n.includes(q)) contains.push(p);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** 場所ごとの、いちばん新しい行った日(なければ null)。 */
export function lastVisitedOn(place: Pick<Place, "visits">): string | null {
  let last: string | null = null;
  for (const v of place.visits) if (last === null || v.visitedOn > last) last = v.visitedOn;
  return last;
}

/** 最後に行った日の新しい順(同じ日は名前順)。 */
export function sortByLastVisit(places: Place[]): Place[] {
  return [...places].sort((a, b) => {
    const la = lastVisitedOn(a) ?? "";
    const lb = lastVisitedOn(b) ?? "";
    if (la !== lb) return la < lb ? 1 : -1;
    return a.name.localeCompare(b.name, "ja");
  });
}

/** 場所の回数: 自分に見える「行った日」の数。同じ場所の同じ日が2件あっても1回。 */
export function visitCount(place: Pick<Place, "visits">): number {
  return new Set(place.visits.map((v: Visit) => v.visitedOn)).size;
}

/** 行った場所(行きたいでないもの)。 */
export const visitedPlaces = (places: Place[]): Place[] => places.filter((p) => !p.wanted && p.visits.length > 0);

/** 「行きたい」の一覧: 足した日の新しい順。 */
export function wantedPlaces(places: Place[]): Place[] {
  return places.filter((p) => p.wanted).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
