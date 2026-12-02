// 作品を部屋(年度)に分ける(docs/SPEC.md §5.4)。部屋の中は、制作日の新しい順(同じ日なら収蔵の新しい順)。
import { fiscalYear, roomName } from "@/lib/age";

export interface Dated {
  madeOn: string;
  createdAt: string;
}

export interface Room<T extends Dated> {
  /** 年度(4月〜翌年3月)。 */
  fiscalYear: number;
  /** 「年中の部屋」「2026年度の部屋」など。 */
  name: string;
  works: T[];
}

export function sortNewestFirst<T extends Dated>(works: T[]): T[] {
  return [...works].sort((a, b) => b.madeOn.localeCompare(a.madeOn) || b.createdAt.localeCompare(a.createdAt));
}

/** 新しい年度の部屋から順に返す。 */
export function groupIntoRooms<T extends Dated>(works: T[], birthDate: string | null | undefined): Room<T>[] {
  const byYear = new Map<number, T[]>();
  for (const work of works) {
    const fy = fiscalYear(work.madeOn);
    byYear.set(fy, [...(byYear.get(fy) ?? []), work]);
  }
  return [...byYear.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([fy, list]) => ({ fiscalYear: fy, name: roomName(birthDate, fy), works: sortNewestFirst(list) }));
}

/** 並び順。「新しい順」は制作日の新しい順(同じ日は収蔵の新しい順)、「古い順」はその逆。 */
export type SortOrder = "newest" | "oldest";

export function sortWorks<T extends Dated>(works: T[], order: SortOrder): T[] {
  const newestFirst = sortNewestFirst(works);
  return order === "newest" ? newestFirst : newestFirst.reverse();
}

/** 額縁で絞り込む。frame が null なら絞り込まない(すべて)。 */
export function filterByFrame<T extends { frame: string }>(works: T[], frame: string | null): T[] {
  return frame === null ? works : works.filter((w) => w.frame === frame);
}
