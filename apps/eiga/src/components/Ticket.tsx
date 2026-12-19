import { PLACE_LABELS, type Movie } from "@/lib/types";
import type { Watch } from "@/lib/types";

export const RATING_LABELS = { 3: "😆 よかった", 2: "🙂 ふつう", 1: "😐 いまいち" } as const;
export const KIDS_LABELS = { 3: "夢中", 2: "ふつう", 1: "あきた" } as const;

const dot = (d: string) => d.replace(/-/g, ".");

/** 観た記録をチケットの形で見せる(右端に通し番号。docs/SPEC.md §7)。 */
export function Ticket({ watch, movie, no, onClick }: { watch: Watch; movie: Movie; no: number; onClick?: () => void }) {
  const body = (
    <>
      <div className="min-w-0 flex-1 px-3 py-2.5 text-left">
        <div className="text-[13px] text-[var(--sub)]">
          {dot(watch.watchedOn)}
          {watch.venue ? `・${watch.venue}` : ""}
        </div>
        <b className="hand block text-[20px] leading-[1.3]">{movie.title}</b>
        <div className="text-[13px] text-[var(--sub)]">
          {watch.rating ? RATING_LABELS[watch.rating] : ""}
          {watch.comment ? `${watch.rating ? "・" : ""}${watch.comment}` : ""}
        </div>
      </div>
      <div className="flex w-[78px] flex-none flex-col justify-center border-l-2 border-dashed border-[var(--line)] px-1 py-2.5 text-center">
        <small className="text-[11px] tracking-[0.1em] text-[var(--sub)]">No.</small>
        <b className="hand text-[20px] leading-[1.1] tracking-[0.04em] text-[var(--accent-text)] [font-variant-numeric:tabular-nums]">{String(no).padStart(4, "0")}</b>
        <span className="text-[11px] text-[var(--sub)]">{PLACE_LABELS[watch.place]}</span>
      </div>
    </>
  );
  const cls = "my-2.5 flex w-full rounded-[10px] bg-[var(--surface-2)] shadow-[0_1px_3px_rgba(0,0,0,0.15)]";
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
