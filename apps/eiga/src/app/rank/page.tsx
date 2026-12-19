"use client";

import { useRef, useState } from "react";
import { Screen } from "@/components/Screen";
import { FilterRow, PrimaryButton } from "@/components/ui";
import { placeInRanking } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { GENRES } from "@/lib/genres";
import { filterRanking, filterSummary, isUnfiltered, move, NO_FILTER } from "@/lib/ranking";
import { watchYears } from "@/lib/stats";
import { PLACE_LABELS, WITH_LABELS, type Place, type With } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";

const MEDAL = ["🥇", "🥈", "🥉"];

// ランキング(docs/SPEC.md §5.4)。自分だけの順位。絞り込んでいないときだけ▲▼で並べ替えられる。
// ▲▼は、保存を待たずに先に並びを動かし(仮の並び)、保存は押した順に1つずつ行う。保存中の行の▲▼は押せない。
// 失敗したら仮の並びを捨てて、サーバーの並びに戻す(#610)。
export default function RankPage() {
  const { data, today, userId, reload, setError } = useEiga();
  const { open, rankFilter: f, setRankFilter: setF } = useUi();
  // 保存中の仮の並び(null ならサーバーの並び)と、保存中の映画。
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const orderRef = useRef<string[] | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pendingCount = useRef(0);
  const failure = useRef<unknown>(null);
  const order = pendingOrder ?? data.rank;
  const byId = new Map(data.movies.map((m) => [m.id, m]));
  const { ranked, unranked } = filterRanking(order, byId, data.watches, f);
  const plain = isUnfiltered(f);
  const years = watchYears(data.watches, Number(today.slice(0, 4)));

  function step(id: string, delta: -1 | 1) {
    if (!userId || saving.has(id)) return;
    const base = orderRef.current ?? data.rank;
    const next = move(base, id, delta);
    const idx = next.indexOf(id);
    if (idx === base.indexOf(id)) return;
    orderRef.current = next;
    setPendingOrder(next);
    setSaving((s) => new Set(s).add(id));
    pendingCount.current += 1;
    queue.current = queue.current.then(async () => {
      try {
        // 前の保存が失敗していたら、続きは保存しない(仮の並びは捨てて戻す)。
        if (failure.current === null) await placeInRanking(userId, id, idx);
      } catch (e) {
        console.error(e);
        reportHandledError("save/eiga-rank-move", e);
        failure.current = e;
      } finally {
        setSaving((s) => {
          const rest = new Set(s);
          rest.delete(id);
          return rest;
        });
        pendingCount.current -= 1;
        if (pendingCount.current === 0) {
          await reload();
          if (pendingCount.current === 0) {
            orderRef.current = null;
            setPendingOrder(null);
            // reload は成功するとエラーを消すので、失敗はそのあとに出す。
            if (failure.current !== null) setError(describeErrorForUser(failure.current, "並べ替えに失敗しました。元の並びに戻しました"));
            failure.current = null;
          }
        }
      }
    });
  }

  return (
    <Screen>
      <h2 className="hand text-[26px]">ランキング</h2>
      <FilterRow label="いつ" options={[["all", "すべて"], ...years.map((y) => [y, `${y}年`] as const)] as ReadonlyArray<readonly [string | number, string]>} value={f.year} onChange={(v) => setF({ ...f, year: v === "all" ? "all" : Number(v) })} />
      <FilterRow label="ジャンル" options={[["all", "すべて"], ...GENRES.map((g) => [g, g] as const)]} value={f.genre} onChange={(v) => setF({ ...f, genre: v })} />
      <FilterRow label="どこで" options={[["all", "すべて"], ...(Object.keys(PLACE_LABELS) as Place[]).map((p) => [p, PLACE_LABELS[p]] as const)]} value={f.place} onChange={(v) => setF({ ...f, place: v as Place | "all" })} />
      <FilterRow label="誰と" options={[["all", "すべて"], ...(Object.keys(WITH_LABELS) as With[]).map((w) => [w, WITH_LABELS[w]] as const)]} value={f.with} onChange={(v) => setF({ ...f, with: v as With | "all" })} />
      {/* 絞っているときだけ、条件の要約と「すべてに戻す」を出す(docs/SPEC.md §5.2。#613)。 */}
      {!plain && (
        <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <p className="min-w-0 flex-1 text-[15px]">
              <b>{filterSummary(f)}</b> で絞り込み中
            </p>
            <PrimaryButton ghost className="flex-none" onClick={() => setF(NO_FILTER)}>
              すべてに戻す
            </PrimaryButton>
          </div>
          <p className="mt-1 text-[13px] text-[var(--sub)]">並べ替えは、すべてに戻すとできます</p>
        </div>
      )}
      <ol>
        {ranked.length === 0 && <p className="py-4 text-sm text-[var(--sub)]">該当する映画はありません。</p>}
        {ranked.map((id, i) => {
          const m = byId.get(id);
          if (!m) return null;
          const top = i < 3;
          return (
            <li key={id} aria-busy={saving.has(id) || undefined} className="flex items-center gap-2 border-b border-[var(--line)] py-2.5">
              <span className={`w-9 flex-none text-center ${top ? "text-[24px]" : "hand text-[18px] text-[var(--sub)]"}`}>{top ? MEDAL[i] : i + 1}</span>
              <button type="button" onClick={() => open({ kind: "movie", movieId: id })} className={`hand min-w-0 flex-1 text-left leading-[1.3] ${top ? "text-[21px]" : "text-[18px]"}`}>
                {m.title}
              </button>
              {plain && (
                <span className="flex flex-none gap-1">
                  <button type="button" aria-label="1つ上へ" disabled={i === 0 || saving.has(id)} onClick={() => step(id, -1)} className="h-11 w-11 rounded-lg disabled:opacity-30">
                    ▲
                  </button>
                  <button type="button" aria-label="1つ下へ" disabled={i === ranked.length - 1 || saving.has(id)} onClick={() => step(id, 1)} className="h-11 w-11 rounded-lg disabled:opacity-30">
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
