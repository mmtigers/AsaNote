"use client";

import { useMemo, useState } from "react";
import { useSessionValue } from "@note/core/platform/sessionState";
import { APP_ID } from "@/lib/appConfig";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { EmptyState } from "@note/core/platform/components/EmptyState";
import { AppHeader } from "@/components/AppHeader";
import { Calendar } from "@/components/Calendar";
import { DrinkRow } from "@/components/DrinkRow";
import { ActionError } from "@note/core/platform/components/FormError";
import { OriginSection } from "@/components/OriginSection";
import { SignInPrompt } from "@/components/SignInPrompt";
import { KINDS, KIND_ICON, KIND_LABEL, isKind, type Kind } from "@/lib/kinds";
import { emptyFilterMessage } from "@/lib/emptyFilter";
import { dominantCountry, drankDrinks, monthKey, monthStats, searchDrinks } from "@/lib/stats";
import { useOsake } from "@/lib/useOsake";

const FIRST_LIMIT = 5;

// これまで(docs/SPEC.md §5.3〜5.4)。種類のしぼり込み・検索・飲んだ日のカレンダー・飲んだお酒。
export default function LogPage() {
  const osake = useOsake();
  // 絞り込み・検索・月・日は、お酒を開いて戻っても同じ条件で出すため sessionStorage に覚える(#643)。
  // 既定(すべて・検索なし)は覚えない。picked(候補から選んだお酒)と showAll は戻ったときに不要なので覚えない。
  const [storedKind, setStoredKind] = useSessionValue(`${APP_ID}:log:kind`, (v): v is Kind => isKind(v));
  const kind: Kind | "all" = storedKind ?? "all";
  const setKind = (value: Kind | "all") => setStoredKind(value === "all" ? null : value);
  const [storedQuery, setStoredQuery] = useSessionValue(`${APP_ID}:log:query`, (v): v is string => v.length > 0);
  const query = storedQuery ?? "";
  const setQuery = (value: string) => setStoredQuery(value === "" ? null : value);
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useSessionValue(`${APP_ID}:log:month`, (v): v is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(v));
  const [day, setDay] = useSessionValue(`${APP_ID}:log:day`, (v): v is string => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v));
  const [showAll, setShowAll] = useState(false);

  const me = osake.me ?? "";
  const all = useMemo(() => drankDrinks(osake.drinks, osake.tastings, me, kind), [osake.drinks, osake.tastings, me, kind]);
  const q = query.trim();
  const hits = useMemo(() => {
    if (picked) return all.filter((s) => s.drink.id === picked);
    return searchDrinks(all.map((s) => ({ ...s, name: s.drink.name })), q);
  }, [all, q, picked]);
  const filtering = (picked !== null || q !== "") && hits.length > 0;
  const base = filtering ? hits : all;
  const baseIds = useMemo(() => new Set(base.map((s) => s.drink.id)), [base]);
  const myTastings = useMemo(() => osake.tastings.filter((t) => t.createdBy === me && baseIds.has(t.drinkId)), [osake.tastings, me, baseIds]);

  // カレンダーは、検索でしぼったお酒をいちばん最近飲んだ日の月を出す(指定がなければ今月)。
  const latestHit = filtering ? base.map((s) => s.lastOn).sort().at(-1) ?? null : null;
  const shown = month ?? (latestHit ? monthKey(latestHit) : monthKey(osake.today));
  const stats = useMemo(() => monthStats(myTastings, shown), [myTastings, shown]);
  const dayDrinkIds = useMemo(() => (day ? new Set(myTastings.filter((t) => t.tastedOn === day).map((t) => t.drinkId)) : null), [myTastings, day]);
  const list = dayDrinkIds ? base.filter((s) => dayDrinkIds.has(s.drink.id)) : base;
  const autoCountry = day ? dominantCountry(list.map((s) => s.drink)) : null;
  const visible = showAll ? list : list.slice(0, FIRST_LIMIT);

  const suggestions = useMemo(() => {
    if (!q || picked) return [];
    const found = hits.slice(0, 8);
    if (found.length === 1 && found[0]!.drink.name === q) return [];
    return found;
  }, [hits, q, picked]);

  const changeKind = (k: Kind | "all") => {
    setKind(k);
    setDay(null);
    setPicked(null);
    setMonth(null);
  };

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-28">
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="これまでの記録を見るには、ログインしてください。" />
        ) : osake.loadFailed ? (
          // まだ一度も読めていないときは、空の一覧(「まだ記録がありません」)を出さない(#529)。
          <LoadFailed message={osake.error} onRetry={osake.reload} />
        ) : (
          <>
            <ActionError message={osake.error} onRetry={osake.reloadNeeded ? osake.reload : undefined} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="種類のしぼり込み">
              {(["all", ...KINDS] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => changeKind(k)}
                  className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-[13px] ${kind === k ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "border-[var(--line)] bg-[var(--surface)]"}`}
                >
                  {k === "all" ? "すべて" : `${KIND_ICON[k]} ${KIND_LABEL[k]}`}
                </button>
              ))}
            </div>

            <div>
              <div className="relative">
                <input
                  type="search"
                  aria-label="飲んだお酒をさがす"
                  placeholder="飲んだお酒をさがす"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPicked(null);
                    setDay(null);
                    setMonth(null);
                  }}
                  className="h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 pr-10 text-[15px]"
                />
                {query && (
                  <button type="button" aria-label="消す" onClick={() => { setQuery(""); setPicked(null); setDay(null); setMonth(null); }} className="absolute top-1/2 right-0 h-11 w-11 -translate-y-1/2 text-[var(--sub)]">✕</button>
                )}
              </div>
              {suggestions.length > 0 && (
                <ul className="mt-1 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                  {suggestions.map((s) => (
                    <li key={s.drink.id}>
                      <button type="button" onClick={() => { setQuery(s.drink.name); setPicked(s.drink.id); setMonth(null); }} className="block w-full px-3 py-2 text-left text-[14px]">
                        {KIND_ICON[s.drink.kind]} {s.drink.name}
                        <span className="ml-2 text-xs text-[var(--sub)]">{s.lastOn.slice(0, 7).replace("-", "/")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {q && <p className="mt-1 text-xs text-[var(--sub)]">{hits.length > 0 ? `${hits.length}本ヒット` : "見つかりません(しぼり込みなし)"}</p>}
            </div>

            <Calendar
              month={shown}
              stats={stats}
              selectedDay={day}
              marked={filtering ? latestHit : null}
              canGoForward={shown < monthKey(osake.today)}
              onMonth={(ym) => { setMonth(ym); setDay(null); }}
              onDay={setDay}
            />

            <section aria-label="飲んだお酒">
              <h2 className="mb-1 text-sm font-bold">飲んだお酒</h2>
              {list.length === 0 ? (
                // 絞り込み中に0件なら、記録が無いのではなく条件に合うものが無いと分かる文と「しぼり込みをはずす」を出す(#542)。
                kind !== "all" || day ? (
                  <EmptyState
                    className="mt-1"
                    title={emptyFilterMessage(kind, day)}
                    action={{ label: "しぼり込みをはずす", onClick: () => (kind !== "all" ? changeKind("all") : setDay(null)) }}
                  />
                ) : (
                  <p className="py-6 text-center text-sm text-[var(--sub)]">まだ記録がありません。下の「きろくする」から、最初の1杯を残しましょう。</p>
                )
              ) : (
                <>
                  <div>{visible.map((s) => <DrinkRow key={s.drink.id} item={s} />)}</div>
                  {!showAll && list.length > FIRST_LIMIT && (
                    <button type="button" onClick={() => setShowAll(true)} className="mt-2 w-full rounded-xl border border-[var(--line)] py-2.5 text-sm">
                      ほかの{list.length - FIRST_LIMIT}本も見る
                    </button>
                  )}
                </>
              )}
            </section>

            <OriginSection key={`${day ?? "-"}:${kind}`} items={list} onlyJapan={kind === "sake"} autoCountry={autoCountry} />
          </>
        )}
      </main>
    </>
  );
}
