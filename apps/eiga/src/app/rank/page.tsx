"use client";

import { Screen } from "@/components/Screen";
import { FilterRow } from "@/components/ui";
import { placeInRanking } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { GENRES } from "@/lib/genres";
import { filterRanking, isUnfiltered, move, NO_FILTER } from "@/lib/ranking";
import { watchYears } from "@/lib/stats";
import { PLACE_LABELS, WITH_LABELS, type Place, type With } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";

const MEDAL = ["🥇", "🥈", "🥉"];

// ランキング(docs/SPEC.md §5.4)。自分だけの順位。絞り込んでいないときだけ▲▼で並べ替えられる。
export default function RankPage() {
  const { data, today, userId, reload, setError } = useEiga();
  const { open, rankFilter: f, setRankFilter: setF } = useUi();
  const byId = new Map(data.movies.map((m) => [m.id, m]));
  const { ranked, unranked } = filterRanking(data.rank, byId, data.watches, f);
  const plain = isUnfiltered(f);
  const years = watchYears(data.watches, Number(today.slice(0, 4)));

  async function step(id: string, delta: -1 | 1) {
    if (!userId) return;
    const next = move(data.rank, id, delta);
    const idx = next.indexOf(id);
    try {
      await placeInRanking(userId, id, idx);
      await reload();
    } catch (e) {
      console.error(e);
      reportHandledError("save/eiga-rank-move", e);
      setError(describeErrorForUser(e, "並べ替えに失敗しました"));
    }
  }

  return (
    <Screen>
      <h2 className="hand text-[26px]">ランキング</h2>
      <FilterRow label="いつ" options={[["all", "すべて"], ...years.map((y) => [y, `${y}年`] as const)] as ReadonlyArray<readonly [string | number, string]>} value={f.year} onChange={(v) => setF({ ...f, year: v === "all" ? "all" : Number(v) })} />
      <FilterRow label="ジャンル" options={[["all", "すべて"], ...GENRES.map((g) => [g, g] as const)]} value={f.genre} onChange={(v) => setF({ ...f, genre: v })} />
      <FilterRow label="どこで" options={[["all", "すべて"], ...(Object.keys(PLACE_LABELS) as Place[]).map((p) => [p, PLACE_LABELS[p]] as const)]} value={f.place} onChange={(v) => setF({ ...f, place: v as Place | "all" })} />
      <FilterRow label="誰と" options={[["all", "すべて"], ...(Object.keys(WITH_LABELS) as With[]).map((w) => [w, WITH_LABELS[w]] as const)]} value={f.with} onChange={(v) => setF({ ...f, with: v as With | "all" })} />
      {!plain && (
        <button type="button" className="self-start text-sm text-[var(--accent-text)] underline" onClick={() => setF(NO_FILTER)}>
          絞り込みをやめる
        </button>
      )}
      <ol>
        {ranked.length === 0 && <p className="py-4 text-sm text-[var(--sub)]">該当する映画はありません。</p>}
        {ranked.map((id, i) => {
          const m = byId.get(id);
          if (!m) return null;
          const top = i < 3;
          return (
            <li key={id} className="flex items-center gap-2 border-b border-[var(--line)] py-2.5">
              <span className={`w-9 flex-none text-center ${top ? "text-[24px]" : "hand text-[18px] text-[var(--sub)]"}`}>{top ? MEDAL[i] : i + 1}</span>
              <button type="button" onClick={() => open({ kind: "movie", movieId: id })} className={`hand min-w-0 flex-1 text-left leading-[1.3] ${top ? "text-[21px]" : "text-[18px]"}`}>
                {m.title}
              </button>
              {plain && (
                <span className="flex flex-none gap-1">
                  <button type="button" aria-label="1つ上へ" disabled={i === 0} onClick={() => void step(id, -1)} className="h-11 w-11 rounded-lg disabled:opacity-30">
                    ▲
                  </button>
                  <button type="button" aria-label="1つ下へ" disabled={i === ranked.length - 1} onClick={() => void step(id, 1)} className="h-11 w-11 rounded-lg disabled:opacity-30">
                    ▼
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {unranked.length > 0 && (
        <section>
          <h3 className="mb-1 mt-3 text-[13px] text-[var(--sub)]">まだ順位をつけていない映画</h3>
          {unranked.map((id) => (
            <button key={id} type="button" onClick={() => open({ kind: "rank", movieId: id })} className="hand block w-full border-b border-[var(--line)] py-3 text-left text-[18px]">
              {byId.get(id)?.title}
            </button>
          ))}
        </section>
      )}
    </Screen>
  );
}
