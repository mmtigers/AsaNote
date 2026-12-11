import { recTags } from "@/components/RecBlock";
import { Tag } from "@/components/ui";
import { diffInDays } from "@note/core/platform/date";
import { releaseState } from "@/lib/movies";
import type { Child, Movie } from "@/lib/types";

/** 映画の1行(題名・ジャンル・オススメ・公開中/もうすぐ)。 */
export function MovieRow({ movie, kids, inGroup, today, onClick, note }: { movie: Movie; kids: Child[]; inGroup: boolean; today: string; onClick: () => void; note?: string }) {
  const rel = releaseState(movie, today);
  return (
    <button type="button" onClick={onClick} className="block w-full border-b border-[var(--line)] px-1 py-3 text-left">
      <b className="hand block text-[19px] leading-[1.35]">{movie.title}</b>
      <div className="mt-0.5">
        {rel === "now" && <Tag tone="warn">公開中</Tag>}
        {rel === "soon" && <Tag tone="warn">あと{movie.releaseOn ? diffInDays(today, movie.releaseOn) : 0}日で公開</Tag>}
        {movie.genres.map((g) => (
          <Tag key={g} tone="gray">
            {g}
          </Tag>
        ))}
        {recTags(movie, kids, inGroup).map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
        {note && <span className="text-[13px] text-[var(--sub)]">{note}</span>}
      </div>
    </button>
  );
}
