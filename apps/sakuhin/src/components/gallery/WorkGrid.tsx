import { FramedImage, hueFromId } from "@/components/FramedImage";
import { resolveFrame } from "@/constants/works";
import { formatAge } from "@/lib/age";
import type { Work } from "@/lib/db/works";

// 額縁に入れた作品を2列で並べる(docs/SPEC.md §6.2)。作品の下に、タイトル・制作日・制作時の年齢と、常設展・実物保管の印。
export function WorkGrid({
  works,
  thumbUrls,
  birthDate,
  emptyMessage,
}: {
  works: Work[];
  thumbUrls: Map<string, string>;
  birthDate: string | null | undefined;
  emptyMessage: string;
}) {
  if (works.length === 0) {
    return <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm leading-relaxed text-[var(--sub)]">{emptyMessage}</p>;
  }
  return (
    <ul className="grid grid-cols-2 items-end gap-x-3.5 gap-y-5">
      {works.map((work) => {
        const url = thumbUrls.get(work.thumbPath);
        const title = work.title || "無題";
        return (
          <li key={work.id} className="flex min-w-0 flex-col gap-2">
            {url ? (
              <FramedImage src={url} alt={title} width={work.width} height={work.height} frame={resolveFrame(work.frame, work.kind)} hue={hueFromId(work.id)} />
            ) : (
              // 写真の URL を取れないときも、同じ大きさの枠を出す(並びを崩さない)。
              <span
                className="frame"
                data-frame={resolveFrame(work.frame, work.kind)}
                style={{ ["--frame-hue" as string]: hueFromId(work.id) }}
                aria-label={`${title}(写真を読み込めませんでした)`}
              >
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
                {work.isFeatured && <span className="rounded-full bg-[var(--accent-soft)] px-2 text-[10px] font-bold text-[var(--accent)]">常設展</span>}
                {work.keepOriginal && <span className="rounded-full bg-[var(--amber-soft)] px-2 text-[10px] font-bold text-[var(--amber)]">実物保管</span>}
              </small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
