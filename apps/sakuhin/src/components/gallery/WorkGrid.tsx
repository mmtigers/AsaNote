import Link from "next/link";
import { FavoriteStar } from "@/components/FavoriteStar";
import { FramedImage } from "@/components/FramedImage";
import { formatAge } from "@/lib/age";
import type { Work } from "@/lib/db/works";

/** 詳細の画面で「前の作品・次の作品」をたどる範囲(どの一覧から開いたか)。 */
export type WorkListContext = "room" | "featured";

export function workHref(id: string, from: WorkListContext): string {
  return `/work?id=${encodeURIComponent(id)}&from=${from}`;
}

// 額縁に入れた作品を2列で並べる(docs/SPEC.md §6.2)。作品の下に、タイトル・制作日・制作時の年齢と、お気に入り(常設展)の印。
// 作品を押すと、詳細の画面を開く(§5.5)。
export function WorkGrid({
  works,
  thumbUrls,
  birthDate,
  emptyMessage,
  context,
  onToggleFavorite,
  pendingIds,
}: {
  works: Work[];
  thumbUrls: Map<string, string>;
  birthDate: string | null | undefined;
  emptyMessage: string;
  context: WorkListContext;
  /** 額縁の右上の☆を押したとき(お気に入りのオン・オフ)。 */
  onToggleFavorite: (work: Work) => void;
  /** ☆を保存している作品の id(押せなくする)。 */
  pendingIds?: ReadonlySet<string>;
}) {
  if (works.length === 0) {
    return <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm leading-relaxed text-[var(--sub)]">{emptyMessage}</p>;
  }
  return (
    <ul className="grid grid-cols-2 items-end gap-x-3.5 gap-y-9">
      {works.map((work) => {
        const url = thumbUrls.get(work.thumbPath);
        const title = work.title || "無題";
        return (
          <li key={work.id} className="museum-item relative min-w-0">
            <Link href={workHref(work.id, context)} className="flex min-w-0 flex-col gap-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
              {url ? (
                <FramedImage src={url} alt={title} width={work.width} height={work.height} frame={work.frame} />
              ) : (
                // 写真の URL を取れないときも、同じ大きさの枠を出す(並びを崩さない)。
                <span className="frame" data-frame={work.frame} aria-label={`${title}(写真を読み込めませんでした)`}>
                  <span className="frame-mat">
                    <span className="block bg-[var(--surface-2)]" style={{ aspectRatio: `${work.width} / ${work.height}` }} />
                  </span>
                </span>
              )}
              <span className="flex min-w-0 flex-col gap-px px-0.5">
                <b className="truncate text-[13px]">{title}</b>
                <small className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums text-[var(--sub)]">
                  <span>{work.madeOn.slice(5).replace("-", "/")}</span>
                  {birthDate && <span>{formatAge(birthDate, work.madeOn)}</span>}
                </small>
              </span>
            </Link>
            {/* ☆は作品を開くリンクの外に置く(押しても開かない)。li が基準なので、いちばん上にある額縁の右上に重なる。 */}
            <FavoriteStar on={work.isFeatured} disabled={pendingIds?.has(work.id)} onToggle={() => onToggleFavorite(work)} />
          </li>
        );
      })}
    </ul>
  );
}
