"use client";

import { MovieRow } from "@/components/MovieRow";
import { Screen } from "@/components/Screen";
import { FilterRow, PrimaryButton } from "@/components/ui";
import { useEiga } from "@/lib/EigaProvider";
import { GENRES } from "@/lib/genres";
import { wantCandidates, type WithFilter } from "@/lib/movies";
import { useUi } from "@/lib/UiProvider";

const WITH_OPTIONS: ReadonlyArray<readonly [WithFilter, string]> = [
  ["me", "自分で"],
  ["couple", "夫婦で"],
  ["family", "家族で"],
];

// 観たい(docs/SPEC.md §5.2)。誰と観るかとジャンルで絞り、おまかせで1本選べる。
export default function WantsPage() {
  const { data, children: kids, inGroup, today } = useEiga();
  const { open, wantWith, setWantWith, wantGenre, setWantGenre } = useUi();
  const list = wantCandidates(data.movies, data.watches, { with: wantWith, genre: wantGenre, children: kids, today });
  const genreOptions: ReadonlyArray<readonly [string, string]> = [["all", "すべて"], ...GENRES.map((g) => [g, g] as const)];
  return (
    <Screen>
      <div className="flex items-center justify-between">
        <h2 className="hand text-[26px]">観たい</h2>
        <PrimaryButton small onClick={() => open({ kind: "movie", movieId: null })}>
          ＋ 足す
        </PrimaryButton>
      </div>
      <FilterRow label="誰と" options={WITH_OPTIONS} value={wantWith} onChange={setWantWith} />
      <FilterRow label="ジャンル" options={genreOptions} value={wantGenre} onChange={setWantGenre} />
      {list.length > 0 && (
        <PrimaryButton ghost onClick={() => open({ kind: "omakase", movieIds: list.map((m) => m.id) })}>
          🎲 おまかせで選ぶ
        </PrimaryButton>
      )}
      <div>
        {list.length === 0 && <p className="py-4 text-sm text-[var(--sub)]">該当する映画はありません。</p>}
        {list.map((m) => (
          <MovieRow key={m.id} movie={m} kids={kids} inGroup={inGroup} today={today} onClick={() => open({ kind: "movie", movieId: m.id })} />
        ))}
      </div>
    </Screen>
  );
}
