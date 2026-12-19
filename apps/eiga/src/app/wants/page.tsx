"use client";

import Link from "next/link";
import { MovieRow } from "@/components/MovieRow";
import { Screen } from "@/components/Screen";
import { FilterRow, PrimaryButton } from "@/components/ui";
import { useEiga } from "@/lib/EigaProvider";
import { GENRES } from "@/lib/genres";
import { wantCandidates, wantWithHint, type WantWithHint, type WithFilter } from "@/lib/movies";
import { useUi } from "@/lib/UiProvider";

const WITH_OPTIONS: ReadonlyArray<readonly [WithFilter, string]> = [
  ["me", "自分で"],
  ["couple", "夫婦で"],
  ["family", "家族で"],
];

// 「誰と」が黙って0件・全件になるときに、一覧の上に出す理由と設定への入口(#608)。
const HINTS: Record<WantWithHint, { text: string; link?: { href: string; label: string } }> = {
  "couple-no-group": { text: "「夫婦で」には、家族グループに入って「家族にもオススメ」にした映画が出ます。", link: { href: "/settings/family", label: "家族の設定へ" } },
  "couple-none": { text: "家族にオススメした映画はまだありません。映画の画面で「家族にもオススメ」をオンにすると出ます。" },
  "family-no-kids": { text: "お子さまが登録されていないため、すべての観たい映画を出しています。", link: { href: "/settings/children", label: "お子さまの設定へ" } },
};

// 観たい(docs/SPEC.md §5.2)。誰と観るかとジャンルで絞り、おまかせで1本選べる。
export default function WantsPage() {
  const { data, children: kids, inGroup, today } = useEiga();
  const { open, wantWith, setWantWith, wantGenre, setWantGenre } = useUi();
  const list = wantCandidates(data.movies, data.watches, { with: wantWith, genre: wantGenre, children: kids, today });
  const hint = wantWithHint(data.movies, data.watches, { with: wantWith, inGroup, childCount: kids.length });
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
      {hint && (
        <p className="rounded-xl bg-[var(--surface-2)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--sub)]">
          {HINTS[hint].text}
          {HINTS[hint].link && (
            <>
              {" "}
              <Link href={HINTS[hint].link.href} className="inline-flex min-h-11 items-center font-bold text-[var(--accent-text)] underline">
                {HINTS[hint].link.label}
              </Link>
            </>
          )}
        </p>
      )}
      {list.length > 0 && (
        <PrimaryButton ghost onClick={() => open({ kind: "omakase", movieIds: list.map((m) => m.id) })}>
          🎲 おまかせで選ぶ
        </PrimaryButton>
      )}
      <div>
        {list.length === 0 && !hint && <p className="py-4 text-sm text-[var(--sub)]">該当する映画はありません。</p>}
        {list.map((m) => (
          <MovieRow key={m.id} movie={m} kids={kids} inGroup={inGroup} today={today} onClick={() => open({ kind: "movie", movieId: m.id })} />
        ))}
      </div>
    </Screen>
  );
}
