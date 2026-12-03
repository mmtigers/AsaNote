import Link from "next/link";
import type { CSSProperties } from "react";
import { FavoriteStar } from "@/components/FavoriteStar";
import { FrameShell, FramedImage } from "@/components/FramedImage";
import { formatAge } from "@/lib/age";
import type { Work } from "@/lib/db/works";

/** 詳細の画面で「前の作品・次の作品」をたどる範囲(どの一覧から開いたか)。 */
export type WorkListContext = "room" | "featured";

export function workHref(id: string, from: WorkListContext): string {
  return `/work?id=${encodeURIComponent(id)}&from=${from}`;
}

/** 2点ずつ、棚の1段に並べる。 */
export function intoShelves<T>(items: T[]): T[][] {
  const shelves: T[][] = [];
  for (let i = 0; i < items.length; i += 2) shelves.push(items.slice(i, i + 2));
  return shelves;
}

/** 棚の1段の半分の幅に対する、額縁の幅(%)。横長は広く、縦長は細くして、大きさに変化を付ける。 */
export function frameWidthPercent(width: number, height: number): number {
  const ratio = width / height;
  if (ratio >= 1) return 92;
  if (ratio >= 0.72) return 76;
  return 66;
}

// 額縁に入れた作品を、木の棚に2点ずつ立てかけて並べる(docs/SPEC.md §6.2)。最後の段が1点だけなら真ん中に置く。
// 棚の下に、タイトル・制作時の年齢・制作日。作品名の行の右端に、お気に入りの☆。
// 作品を開くリンクはタイトルに置き、その押せる範囲を作品全体へ広げる(☆はその上に重ね、押しても開かない)。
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
  /** 作品名の右の☆を押したとき(お気に入りのオン・オフ)。 */
  onToggleFavorite: (work: Work) => void;
  /** ☆を保存している作品の id(押せなくする)。 */
  pendingIds?: ReadonlySet<string>;
}) {
  if (works.length === 0) {
    return <p className="museum-empty">{emptyMessage}</p>;
  }
  return (
    <div className="flex flex-col">
      {intoShelves(works).map((shelf) => (
        <ul key={shelf[0]!.id} className="museum-shelf-row">
          {shelf.map((work) => {
            const url = thumbUrls.get(work.thumbPath);
            const title = work.title || "無題";
            const age = formatAge(birthDate, work.madeOn);
            const alone = shelf.length === 1;
            const frameStyle: CSSProperties = { width: `${frameWidthPercent(work.width, work.height) * (alone ? 0.5 : 1)}%` };
            return (
              <li key={work.id} className={`museum-item ${alone ? "col-span-2" : ""}`}>
                <div className="museum-item-stage">
                  <div className="museum-item-frame" style={frameStyle}>
                    <span aria-hidden="true" className="museum-glow" />
                    <div className="museum-lean">
                      {url ? (
                        <FramedImage src={url} alt={title} width={work.width} height={work.height} frame={work.frame} />
                      ) : (
                        // 写真の URL を取れないときも、同じ大きさの枠を出す(並びを崩さない)。
                        <FrameShell frame={work.frame} label={`${title}(写真を読み込めませんでした)`}>
                          <span className="block bg-[var(--surface-2)]" style={{ aspectRatio: `${work.width} / ${work.height}` }} />
                        </FrameShell>
                      )}
                    </div>
                    <span aria-hidden="true" className="museum-contact" />
                  </div>
                </div>
                <span aria-hidden="true" className="museum-shelf" />
                <div className="museum-caption">
                  <div className="museum-caption-row">
                    <Link href={workHref(work.id, context)} className="museum-caption-link">
                      <b className="museum-caption-title">{title}</b>
                    </Link>
                    <FavoriteStar
                      className="museum-star"
                      on={work.isFeatured}
                      disabled={pendingIds?.has(work.id)}
                      onToggle={() => onToggleFavorite(work)}
                    />
                  </div>
                  <small className="museum-caption-meta">
                    {age && <span>{age}</span>}
                    <span>{work.madeOn.slice(5).replace("-", ".")}</span>
                  </small>
                </div>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}
