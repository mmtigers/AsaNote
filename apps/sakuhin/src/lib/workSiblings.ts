import { DEFAULT_LIST_VIEW, type WorkListContext, type WorkListView } from "@/components/gallery/WorkGrid";
import { FRAMES, type FrameStyle } from "@/constants/works";
import type { Work } from "@/lib/db/works";
import { fiscalYear } from "@/lib/age";
import { filterByFrame, sortWorks } from "@/lib/rooms";

/** 開いた一覧の値(URL の from)。知らない値は、部屋として扱う。 */
export function parseContext(value: string | null): WorkListContext {
  return value === "featured" ? value : "room";
}

/** 一覧の並び順と額縁の絞り込み(URL の order・frame。#580)。無い・知らない値は既定(新しい順・すべて)。 */
export function parseListView(order: string | null, frame: string | null): WorkListView {
  return {
    order: order === "oldest" ? "oldest" : "newest",
    frame: FRAMES.some((f) => f.value === frame) ? (frame as FrameStyle) : null,
  };
}

/**
 * 詳細の画面で「前の作品・次の作品」をたどる範囲(SPEC §5.5)。開いた一覧と同じ並び(並び順・額縁の絞り込み。#580)。
 * 部屋なら同じ子どもの同じ年度、常設展(お気に入り)なら同じ子どもの、その印の作品。
 * 開いている作品は、詳細で額縁を変えて絞り込みから外れても、その位置に残す(前後をたどれなくならないように)。
 */
export function siblingsOf(work: Work, works: Work[], context: WorkListContext, view: WorkListView = DEFAULT_LIST_VIEW): Work[] {
  const sameChild = works.filter((w) => w.childId === work.childId);
  const fy = fiscalYear(work.madeOn);
  const inList = context === "featured" ? sameChild.filter((w) => w.isFeatured) : sameChild.filter((w) => fiscalYear(w.madeOn) === fy);
  const filtered = view.frame === null ? inList : [...new Set([...filterByFrame(inList, view.frame), work])];
  return sortWorks(filtered, view.order);
}
