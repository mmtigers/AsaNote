import type { WorkListContext } from "@/components/gallery/WorkGrid";
import type { Work } from "@/lib/db/works";
import { fiscalYear } from "@/lib/age";
import { sortNewestFirst } from "@/lib/rooms";

/** 開いた一覧の値(URL の from)。知らない値は、部屋として扱う。 */
export function parseContext(value: string | null): WorkListContext {
  return value === "featured" || value === "keep" ? value : "room";
}

/**
 * 詳細の画面で「前の作品・次の作品」をたどる範囲(SPEC §5.5)。開いた一覧と同じ並び。
 * 部屋なら同じ子どもの同じ年度、常設展・実物保管なら同じ子どもの、その印の作品。
 */
export function siblingsOf(work: Work, works: Work[], context: WorkListContext): Work[] {
  const sameChild = works.filter((w) => w.childId === work.childId);
  if (context === "featured") return sortNewestFirst(sameChild.filter((w) => w.isFeatured));
  if (context === "keep") return sortNewestFirst(sameChild.filter((w) => w.keepOriginal));
  const fy = fiscalYear(work.madeOn);
  return sortNewestFirst(sameChild.filter((w) => fiscalYear(w.madeOn) === fy));
}
