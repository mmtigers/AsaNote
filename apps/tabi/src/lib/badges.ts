// 称号(バッジ)の条件・現在値・新しく取れた称号(docs/SPEC.md §5.6・§6)。記録からそのつど計算し、DB には保存しない。
import type { Place } from "./types";
import { visitedPlaces } from "./places";
import { myRating } from "./stamps";
import { completedPrefGroups } from "./collections";
import { totals } from "./stats";
import { REGIONS } from "@note/core/map/japan";

export type Badge = { id: string; icon: string; name: string; desc: string; cur: number; goal: number; earned: boolean };

/** 地方ごとに、行った県の数 / 県の数。 */
export function regionProgress(places: Place[]): { name: string; done: number; total: number }[] {
  const got = new Set(
    visitedPlaces(places)
      .filter((p) => p.country === "JP" && p.pref)
      .map((p) => p.pref as string),
  );
  return REGIONS.map((r) => ({ name: r.name, done: r.prefs.filter((id) => got.has(id)).length, total: r.prefs.length }));
}

export function computeBadges(places: Place[], me: string): Badge[] {
  const visited = visitedPlaces(places);
  const t = totals(places);
  const regionsDone = regionProgress(places).filter((r) => r.done === r.total).length;
  const allVisits = visited.flatMap((p) => p.visits);
  const familyVisits = allVisits.filter((v) => v.withWhom.includes("family")).length;
  const perYear = new Map<string, number>();
  for (const v of allVisits) perYear.set(v.visitedOn.slice(0, 4), (perYear.get(v.visitedOn.slice(0, 4)) ?? 0) + 1);
  const defs: Omit<Badge, "earned">[] = [
    { id: "first", icon: "🎫", name: "はじめの一歩", desc: "はじめてスタンプを押す", cur: visited.length, goal: 1 },
    { id: "pref10", icon: "🗾", name: "10県めぐり", desc: "10都道府県に行く", cur: t.prefs, goal: 10 },
    { id: "pref30", icon: "🚄", name: "30県めぐり", desc: "30都道府県に行く", cur: t.prefs, goal: 30 },
    { id: "pref47", icon: "👑", name: "全国制覇", desc: "47都道府県すべてに行く", cur: t.prefs, goal: 47 },
    { id: "reg1", icon: "🧭", name: "地方コンプリート", desc: "ひとつの地方の県を全部埋める", cur: regionsDone, goal: 1 },
    { id: "abroad", icon: "✈️", name: "海外デビュー", desc: "海外のスタンプを押す", cur: visited.filter((p) => p.country !== "JP").length, goal: 1 },
    { id: "again", icon: "🔁", name: "おなじみさん", desc: "同じ場所に5回行く", cur: Math.max(0, ...visited.map((p) => new Set(p.visits.map((v) => v.visitedOn)).size)), goal: 5 },
    { id: "fam10", icon: "👨‍👩‍👧", name: "家族みんなで", desc: "家族みんなで10回行く", cur: familyVisits, goal: 10 },
    { id: "col1", icon: "🏯", name: "コレクター", desc: "コレクションの1県分を埋め切る", cur: completedPrefGroups(places), goal: 1 },
    { id: "year10", icon: "🌞", name: "おでかけ上手", desc: "1年に10回行く", cur: Math.max(0, ...perYear.values()), goal: 10 },
    { id: "fav10", icon: "💛", name: "お気に入り10", desc: "「また行きたい」の場所を10か所", cur: visited.filter((p) => myRating(p, me) === 1).length, goal: 10 },
  ];
  return defs.map((b) => ({ ...b, cur: Math.min(b.cur, b.goal), earned: b.cur >= b.goal }));
}

/** 記録の追加の前後で比べ、新しく取れた称号を返す。 */
export function newlyEarned(before: Place[], after: Place[], me: string): Badge[] {
  const had = new Set(computeBadges(before, me).filter((b) => b.earned).map((b) => b.id));
  return computeBadges(after, me).filter((b) => b.earned && !had.has(b.id));
}
