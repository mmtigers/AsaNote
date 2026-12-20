"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSessionValue } from "@note/core/platform/sessionState";
import { APP_ID } from "@/lib/appConfig";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { ActionError } from "@note/core/platform/components/FormError";
import { RecipeArt } from "@/components/RecipeArt";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { GOLD_LEVEL, SORT_ORDERS, filterRecipes, level, nextNo, sortRecipes, timesMade, type SortOrder } from "@/lib/recipes";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { useCookbook } from "@/lib/useCookbook";
import { usePhotoUrls } from "@/lib/usePhotoUrls";

const pad = (n: number) => String(n).padStart(3, "0");

// 図鑑(docs/SPEC.md §5・G10・G11・G23)。番号・絵・レベルと★・作った回数のカードを3列に並べる。
// 並び順はよく作る順(初期)・最近作った順・番号順。🔍で料理名を探せる。末尾の「？ 次の一品」から足す。
export default function Zukan() {
  const lastSeenVersion = useLastSeenVersion();
  const { loading, signedIn, loadFailed, recipes, logs, error, reload } = useCookbook();
  // 並び順と検索語は、レシピを開いて戻っても同じ条件で出すため sessionStorage に覚える(#643)。
  // 既定(よく作る順・検索なし)は覚えない。検索語があるときは検索欄を開いた状態で戻す。
  const [storedOrder, setStoredOrder] = useSessionValue(
    `${APP_ID}:zukan:order`,
    (v): v is SortOrder => SORT_ORDERS.some((o) => o.value === v),
  );
  const order: SortOrder = storedOrder ?? "count";
  const setOrder = (value: SortOrder) => setStoredOrder(value === "count" ? null : value);
  const [storedQuery, setStoredQuery] = useSessionValue(`${APP_ID}:zukan:query`, (v): v is string => v.length > 0);
  const query = storedQuery ?? "";
  const setQuery = (value: string) => setStoredQuery(value === "" ? null : value);
  const [searchingState, setSearching] = useState<boolean | null>(null);
  const searching = searchingState ?? query !== "";
  const [showHidden, setShowHidden] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const shown = useMemo(() => sortRecipes(filterRecipes(recipes, query, showHidden), logs, order), [recipes, logs, query, showHidden, order]);
  const hiddenCount = recipes.filter((r) => r.hidden).length;
  const shotUrls = usePhotoUrls(shown.map((r) => r.shots[0]?.path ?? ""));
  const q = query.trim();

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        {!loadFailed && <ActionError message={error} onRetry={reload} />}
        {loading ? (
          <SkeletonGroup className="grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} className="h-36 w-full rounded-2xl" />
            ))}
          </SkeletonGroup>
        ) : !signedIn ? (
          <SignInPrompt message="ごはんノートは、作るたびの「ちょい変え」を家族で残して、わが家の味を育てるアプリです。使うにはログインしてください。" />
        ) : loadFailed ? (
          // まだ一度も読めていないときは、はじめの料理を「まだ記録なし」で並べない(#529)。
          <LoadFailed message={error} onRetry={reload} />
        ) : (
          <>
            <div className="flex items-start gap-1.5">
              <div className="flex min-w-0 flex-1 flex-wrap gap-2" role="group" aria-label="並び順">
                <button
                  type="button"
                  aria-label="料理名でさがす"
                  aria-expanded={searching}
                  onClick={() => {
                    setSearching(!searching);
                    if (searching) setQuery("");
                  }}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 py-1.5 text-[13px] ${searching ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--surface)]"}`}
                >
                  🔍
                </button>
                {SORT_ORDERS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={order === o.value}
                    onClick={() => setOrder(o.value)}
                    className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--sub)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:text-[var(--ink)]"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {/* レベル・★・回数の意味と、金色になる条件(SPEC §3・G11。#595)。 */}
              <button
                type="button"
                aria-label="レベルの説明"
                aria-expanded={showHelp}
                aria-controls="zukan-level-help"
                onClick={() => setShowHelp(!showHelp)}
                className={`flex min-h-11 min-w-11 flex-none items-center justify-center rounded-full border text-[15px] font-bold ${showHelp ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--sub)]"}`}
              >
                ？
              </button>
            </div>
            {showHelp && (
              <p id="zukan-level-help" className="rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-sm leading-relaxed">
                「Lv.」は、作った記録に夫婦のどちらかが「また作る」を付けた回数です。★はレベルの数だけ付き、Lv.{GOLD_LEVEL} になると金色のカードになります。「〇回」は作った回数です。
              </p>
            )}
            {searching && (
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="料理名でさがす"
                aria-label="料理名"
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-base"
              />
            )}
            {shown.length === 0 && q ? (
              <div className="flex flex-col items-start gap-2 rounded-2xl bg-[var(--surface-2)] px-4 py-5 text-sm">
                <p>「{q}」は見つかりません。</p>
                <Link href={`/edit?name=${encodeURIComponent(q)}`} className="font-bold text-[var(--accent-text)] underline">
                  「{q}」をふやす
                </Link>
              </div>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {shown.map((r) => {
                  const lv = level(r.id, logs);
                  const times = timesMade(r.id, logs);
                  return (
                    <li key={r.id}>
                      <Link
                        href={`/recipe?id=${encodeURIComponent(r.id)}`}
                        data-gold={lv >= GOLD_LEVEL}
                        className={`zukan-card flex h-full flex-col items-center rounded-2xl px-0.5 pt-1.5 pb-2 text-center text-[13px] leading-snug ${r.hidden ? "opacity-45" : ""}`}
                      >
                        <small className="text-[12px]">No.{pad(r.no)}</small>
                        <span className="my-0.5 block h-16 w-[86%]">
                          <RecipeArt recipe={r} shotUrl={r.shots[0] ? shotUrls.get(r.shots[0].path) : undefined} />
                        </span>
                        <b className="break-all">{r.name}</b>
                        <span className="text-[12px]">
                          {times === 0 ? "まだ記録なし" : `${lv > 0 ? `Lv.${lv} ${"★".repeat(Math.min(lv, GOLD_LEVEL))}・` : ""}${times}回`}
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {!q && (
                  <li>
                    <Link
                      href="/edit"
                      className="flex h-full flex-col items-center rounded-2xl border-[3px] border-dashed border-[var(--zukan-border)] px-0.5 pt-1.5 pb-2 text-center text-[13px] leading-snug text-[var(--sub)]"
                    >
                      <small className="text-[12px]">No.{pad(nextNo(recipes))}</small>
                      <span aria-hidden="true" className="my-0.5 flex h-16 items-center text-4xl">
                        ？
                      </span>
                      <b>次の一品</b>
                      <span className="text-[12px]">ふやす</span>
                    </Link>
                  </li>
                )}
              </ul>
            )}
            {hiddenCount > 0 && (
              <button type="button" onClick={() => setShowHidden(!showHidden)} className="self-center py-2 text-sm text-[var(--sub)] underline">
                {showHidden ? "隠した料理をしまう" : `隠した料理(${hiddenCount})を見る`}
              </button>
            )}
          </>
        )}
      </main>
    </>
  );
}
