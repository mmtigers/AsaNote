"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { MovieRow } from "@/components/MovieRow";
import { Screen } from "@/components/Screen";
import { createMovie } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { canCreateFromQuery, pickRows } from "@/lib/movies";
import { useUi } from "@/lib/UiProvider";

// きょう(ホーム。docs/SPEC.md §5.1)。「今日、なに観た?」で、観たい・観た映画から選んで記録する。
export default function Home() {
  const { data, children: kids, inGroup, today, reload, setError } = useEiga();
  const { open } = useUi();
  const [q, setQ] = useState("");
  // 「新しく足す」で使う映画の id。失敗してもう一度押しても同じ映画になる(二重にならない。#487)。足せたら次の id にする。
  const [freshId, setFreshId] = useState(() => crypto.randomUUID());
  const rows = pickRows(data.movies, data.watches, q, today);

  async function createFresh() {
    try {
      const id = await createMovie({ title: q.trim(), genres: [], releaseOn: null, recommendFamily: false, kidRecommends: {}, memo: "" }, freshId);
      setFreshId(crypto.randomUUID());
      await reload();
      open({ kind: "record", movieId: id, fresh: true });
      setQ("");
    } catch (e) {
      console.error(e);
      reportHandledError("save/eiga-fresh-movie", e);
      setError(describeErrorForUser(e, "保存に失敗しました"));
    }
  }

  return (
    <Screen notice>
      <h2 className="hand text-[26px]">今日、なに観た?</h2>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="題名を入れる(観たい・観た映画から探します)"
        className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]"
      />
      {canCreateFromQuery(data.movies, q) && (
        <button type="button" onClick={() => void createFresh()} className="rounded-[10px] bg-[var(--accent-strong)] px-4 py-3 text-left font-bold text-[var(--accent-ink)]">
          「{q.trim()}」をはじめての映画として記録
        </button>
      )}
      <div>
        {rows.length === 0 && !q.trim() && <p className="py-4 text-sm text-[var(--sub)]">観たい映画がまだありません。「観たい」タブから足せます。</p>}
        {rows.map((r) => (
          <MovieRow
            key={r.movie.id}
            movie={r.movie}
            kids={kids}
            inGroup={inGroup}
            today={today}
            note={r.kind === "watched" ? ` 観た(${r.lastWatched?.replace(/-/g, ".")})` : undefined}
            onClick={() => open({ kind: "record", movieId: r.movie.id })}
          />
        ))}
      </div>
    </Screen>
  );
}
