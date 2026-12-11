// 好みの計算(docs/SPEC.md §6)。画面から切り離して、単体テストする。
import { AXIS, BODY, LIKED, STEP_POSITION, type Kind, type Step } from "./kinds";
import type { Drink, Tasting } from "./types";

/** 好みが出るのに必要な「また飲みたい」の本数。 */
export const MIN_LIKED = 3;
/** 好みのひとことで、左・右の言葉にする境目(平均がこれ未満なら左、これより大きければ右)。 */
export const SIDE_LOW = 40;
export const SIDE_HIGH = 60;
/** 「いちばん好みに近い」に出す本数。 */
export const NEAREST_COUNT = 3;

/** 地図の点: お酒ごとの、その人の最新の記録 1つ。x = 種類ごとの味、y = 飲みごたえ(0〜100)。 */
export type TastePoint = {
  drink: Drink;
  tasting: Tasting;
  x: number;
  y: number;
};

export type Preference = {
  x: number;
  y: number;
  /** 平均に使った「また飲みたい」の本数 */
  count: number;
  /** 例「「辛口・しっかり」寄り」「「ふつう」あたり」 */
  text: string;
};

/** 新しい記録のほうが先(飲んだ日 → 付けた日時 → id の順)。 */
function newerFirst(a: Tasting, b: Tasting): number {
  return (
    b.tastedOn.localeCompare(a.tastedOn) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
  );
}

/** お酒ごとの、その人の最新の記録。drinks は、自分に見えるお酒(DB の RLS を通ったもの)を渡す。 */
export function latestTastings(drinks: readonly Drink[], tastings: readonly Tasting[], who: string): Map<string, Tasting> {
  const visible = new Set(drinks.map((d) => d.id));
  const latest = new Map<string, Tasting>();
  for (const t of [...tastings].sort(newerFirst)) {
    if (t.createdBy !== who || !visible.has(t.drinkId) || latest.has(t.drinkId)) continue;
    latest.set(t.drinkId, t);
  }
  return latest;
}

/** 選んだ人・選んだ種類の、地図の点。 */
export function tastePoints(
  drinks: readonly Drink[],
  tastings: readonly Tasting[],
  kind: Kind,
  who: string,
): TastePoint[] {
  const ofKind = drinks.filter((d) => d.kind === kind);
  const latest = latestTastings(ofKind, tastings, who);
  const points: TastePoint[] = [];
  for (const drink of ofKind) {
    const tasting = latest.get(drink.id);
    if (!tasting) continue;
    points.push({ drink, tasting, x: STEP_POSITION[tasting.axis], y: STEP_POSITION[tasting.body] });
  }
  return points;
}

/** 同じ位置に重なる点を少しずらして描くための、お酒の id から決まるずれ(-4〜4)。 */
export function dotOffset(id: string): { dx: number; dy: number } {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { dx: (h % 9) - 4, dy: (Math.floor(h / 9) % 9) - 4 };
}

function liked(points: readonly TastePoint[]): TastePoint[] {
  return points.filter((p) => p.tasting.rating === LIKED);
}

/** 好みが出るまで、あと何本か(出ているなら 0)。 */
export function likedRemaining(points: readonly TastePoint[]): number {
  return Math.max(0, MIN_LIKED - liked(points).length);
}

/** 平均が低ければ左の言葉、高ければ右の言葉、その間は「ふつう」。 */
export function sideWord(value: number, [low, high]: readonly [string, string]): string {
  if (value < SIDE_LOW) return low;
  if (value > SIDE_HIGH) return high;
  return "ふつう";
}

/** 好み = 「また飲みたい」の点の x・y の平均。3本以上たまったときだけ。 */
export function preferenceOf(points: readonly TastePoint[], kind: Kind): Preference | null {
  const good = liked(points);
  if (good.length < MIN_LIKED) return null;
  const x = good.reduce((s, p) => s + p.x, 0) / good.length;
  const y = good.reduce((s, p) => s + p.y, 0) / good.length;
  const words = [sideWord(x, AXIS[kind].ends), sideWord(y, BODY.ends)].filter((w) => w !== "ふつう");
  return {
    x,
    y,
    count: good.length,
    text: words.length ? `「${words.join("・")}」寄り` : "「ふつう」あたり",
  };
}

/** 好みからの距離。 */
export function distanceFrom(pref: { x: number; y: number }, p: { x: number; y: number }): number {
  return Math.hypot(p.x - pref.x, p.y - pref.y);
}

/** いちばん好みに近い = 「また飲みたい」の点を、好みからの距離が近い順に n 本。 */
export function nearestToPreference(
  points: readonly TastePoint[],
  pref: Preference,
  n: number = NEAREST_COUNT,
): TastePoint[] {
  return liked(points)
    .map((p) => ({ p, d: distanceFrom(pref, p) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map((x) => x.p);
}

/** 味の5段階(1〜5)を地図の位置に置いて、好みに近い順に並べる(好みがなければ、渡した順のまま)。 */
export function sortByPreference<T extends { axis: Step; body: Step }>(items: readonly T[], pref: Preference | null): T[] {
  if (!pref) return [...items];
  return items
    .map((item, i) => ({
      item,
      i,
      d: distanceFrom(pref, { x: STEP_POSITION[item.axis], y: STEP_POSITION[item.body] }),
    }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.item);
}
