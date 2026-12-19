"use client";

import { useState } from "react";
import { MovieRow } from "@/components/MovieRow";
import { Screen } from "@/components/Screen";
import { useEiga } from "@/lib/EigaProvider";
import { canCreateFromQuery, pickRows } from "@/lib/movies";
import { useUi } from "@/lib/UiProvider";

// きょう(ホーム。docs/SPEC.md §5.1)。「今日、なに観た?」で、観たい・観た映画から選んで記録する。
export default function Home() {
  const { data, children: kids, inGroup, today } = useEiga();
  const { open } = useUi();
  const [q, setQ] = useState("");
  const rows = pickRows(data.movies, data.watches, q, today);

  // 「はじめての映画として記録」。ここでは映画を作らず、記録の画面で「記録する」を押したときに映画と記録をまとめて作る。
  // やめたら何も残らず、連打しても映画は増えない(#605)。
  function recordFresh() {
    open({ kind: "record", movieId: null, title: q.trim() });
    setQ("");
  }

  return (
    <Screen notice>
      <h2 className="hand text-[26px]">今日、なに観た?</h2>
      <input
        aria-label="題名でさがす"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="題名を入れる(観たい・観た映画から探します)"
        className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]"
      />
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
      {/* 打ちかけで押しまちがえないよう、候補の一覧の最後に置く(docs/SPEC.md §5.1。#605)。 */}
      {canCreateFromQuery(data.movies, q) && (
        <button type="button" onClick={recordFresh} className="min-h-11 rounded-[10px] bg-[var(--accent-strong)] px-4 py-3 text-left font-bold text-[var(--accent-ink)]">
          「{q.trim()}」をはじめての映画として記録
        </button>
      )}
    </Screen>
  );
}
