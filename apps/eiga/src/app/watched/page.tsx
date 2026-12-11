"use client";

import { Screen } from "@/components/Screen";
import { Ticket } from "@/components/Ticket";
import { FilterRow } from "@/components/ui";
import { useEiga } from "@/lib/EigaProvider";
import { numberWatches, watchYears, yearCount } from "@/lib/stats";
import { useUi } from "@/lib/UiProvider";

// 観た(docs/SPEC.md §5.3)。自分の観た記録をチケットで、年ごとに見る。
export default function WatchedPage() {
  const { data, today } = useEiga();
  const { open, watchedYear, setWatchedYear } = useUi();
  const thisYear = Number(today.slice(0, 4));
  const years = watchYears(data.watches, thisYear);
  const year = watchedYear ?? thisYear;
  const count = yearCount(data.watches, year);
  const list = numberWatches(data.watches)
    .filter((w) => Number(w.watchedOn.slice(0, 4)) === year)
    .reverse();
  const options = years.map((y) => [y, `${y}年`] as const);
  return (
    <Screen>
      <h2 className="hand text-[26px]">観た</h2>
      <FilterRow label="年" options={options} value={year} onChange={setWatchedYear} />
      <p className="text-sm text-[var(--sub)]">
        {year}年は {count.total}本(映画館 {count.theater}・家 {count.home})
      </p>
      <div>
        {list.length === 0 && <p className="py-4 text-sm text-[var(--sub)]">この年の記録はありません。</p>}
        {list.map((w) => {
          const movie = data.movies.find((m) => m.id === w.movieId);
          return movie ? <Ticket key={w.id} watch={w} movie={movie} no={w.no} onClick={() => open({ kind: "watch", watchId: w.id })} /> : null;
        })}
      </div>
    </Screen>
  );
}
