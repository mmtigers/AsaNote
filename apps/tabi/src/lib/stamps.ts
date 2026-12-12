// スタンプの色と枠・傾き(docs/SPEC.md §5.5)。
import type { Place, Rating } from "./types";
import { lastVisitedOn, visitCount } from "./places";

export type StampInk = "shu" | "ai" | "sumi" | "sumiLight";
export type StampRing = "double" | "single" | "dashed";
export type StampStyle = { ink: StampInk; ring: StampRing };

/** 自分の評価 → インクと枠。評価なし(家族の場所で、自分がまだ付けていない)は うすい墨・一重。 */
export function stampStyle(rating: Rating | null): StampStyle {
  if (rating === 1) return { ink: "shu", ring: "double" };
  if (rating === 2) return { ink: "ai", ring: "single" };
  if (rating === 3) return { ink: "sumi", ring: "dashed" };
  return { ink: "sumiLight", ring: "single" };
}

/** 自分の評価: 最後に行った日の記録に付けた自分の評価。その日の記録に付いていなければ、新しい順にさかのぼる。 */
export function myRating(place: Pick<Place, "visits">, me: string): Rating | null {
  const sorted = [...place.visits].sort((a, b) => (a.visitedOn < b.visitedOn ? 1 : a.visitedOn > b.visitedOn ? -1 : 0));
  for (const v of sorted) {
    const r = v.ratings[me];
    if (r) return r;
  }
  return null;
}

/** 場所ごとに決まった、ごくわずかな傾き(-4〜+4 度)。 */
export function stampTilt(placeId: string): number {
  let h = 0;
  for (let i = 0; i < placeId.length; i++) h = (h * 31 + placeId.charCodeAt(i)) >>> 0;
  return (h % 9) - 4;
}

/** 県(や国)の代表スタンプ: 回数が最も多い場所。同じなら最後に行った日が新しい場所。 */
export function representative(places: Place[]): Place | null {
  let best: Place | null = null;
  for (const p of places) {
    if (!best) {
      best = p;
      continue;
    }
    const c = visitCount(p) - visitCount(best);
    if (c > 0 || (c === 0 && (lastVisitedOn(p) ?? "") > (lastVisitedOn(best) ?? ""))) best = p;
  }
  return best;
}

/** スタンプの中央に出す名前(長ければ省略)。 */
export function stampLabel(name: string): { text: string; size: number } {
  const text = name.length > 7 ? name.slice(0, 6) + "…" : name;
  return { text, size: text.length > 4 ? 11 : 13 };
}
