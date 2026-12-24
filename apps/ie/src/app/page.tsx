"use client";

import { useState } from "react";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { CheckLine } from "@/components/CheckLine";
import { ActionError } from "@note/core/platform/components/FormError";
import { ItemSheet } from "@/components/ItemSheet";
import { PresetPrompt } from "@/components/PresetPrompt";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { carriedOver, checksOf, formatDay, isComplete, lastYearDoneDate, progressOf, thisMonthItems, totalProgress } from "@/lib/progress";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { useIe } from "@/lib/useIe";

// きょう(ホーム。docs/SPEC.md §5)。今月やることだけを出す。真ん中の丸いボタンからここへ戻る。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  const ie = useIe();
  const { year, month } = ie.now;
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = ie.items.find((i) => i.id === openId) ?? null;

  const thisMonth = thisMonthItems(ie.items, month, year);
  const todo = thisMonth.filter((i) => !isComplete(i, year));
  const late = carriedOver(ie.items, month, year);
  const total = totalProgress(ie.items, year);
  const lead = todo.length > 0 ? `今月は、${todo.map((i) => i.title).join("と")}の月。` : thisMonth.length > 0 ? "今月の分は、ぜんぶそろいました。" : "今月は、のんびりの月です。";

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        {!ie.loadFailed && <ActionError message={ie.error} onRetry={ie.reloadNeeded ? ie.reload : undefined} />}
        {ie.loading ? (
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-16 w-24 rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !ie.signedIn ? (
          <SignInPrompt message="いえノートは、毎年くり返す家のことを、去年の記録から今年の段取りにするアプリです。夫婦で共有するため、使うにはログインしてください。" />
        ) : ie.loadFailed ? (
          <LoadFailed message={ie.error} onRetry={ie.reload} />
        ) : ie.items.length === 0 ? (
          <PresetPrompt ie={ie} />
        ) : (
          <>
            <div>
              <p className="hand text-[64px] leading-none text-[var(--accent-text)]">
                {month}
                <small className="ml-0.5 text-[22px] text-[var(--sub)]">月</small>
              </p>
              <p className="hand mt-2 text-2xl leading-snug">{lead}</p>
              {total.total > 0 && (
                <p className="mt-1 text-[12.5px] text-[var(--sub)]">
                  {year}年は、チェック {total.done}/{total.total} が済んでいます
                </p>
              )}
            </div>

            {thisMonth.map((item) => {
              const p = progressOf(item, year);
              const doneOn = lastYearDoneDate(item, year);
              const lastMemo = item.memos[year - 1];
              return (
                <section key={item.id} className="mt-3">
                  <button type="button" onClick={() => setOpenId(item.id)} className="hand flex items-baseline gap-2 text-left text-xl">
                    {item.title}
                    <span className="font-sans text-[12.5px] text-[var(--sub)]">
                      {p.done}/{p.total}
                    </span>
                  </button>
                  {doneOn && <p className="text-[12.5px] text-[var(--sub)]">去年は{formatDay(doneOn)}に済ませました</p>}
                  {lastMemo && <p className="text-[12.5px] text-[var(--sub)]">去年のメモ: {lastMemo}</p>}
                  <div className="grid-paper mt-1.5">
                    {checksOf(item, year).map((c) => (
                      <CheckLine key={c.id} check={c} onToggle={() => void ie.actions.toggle(c)} />
                    ))}
                  </div>
                </section>
              );
            })}

            {late.length > 0 && (
              <section className="mt-5">
                <h2 className="hand mb-1 border-b border-dashed border-[var(--line)] pb-0.5 text-[17px] font-normal text-[var(--sub)]">持ち越し</h2>
                {late.map((item) => {
                  const p = progressOf(item, year);
                  return (
                    <button key={item.id} type="button" onClick={() => setOpenId(item.id)} className="flex min-h-11 w-full items-center gap-2 text-left">
                      <span className="min-w-0 flex-1">
                        {item.title} <span className="text-[12.5px] text-[var(--sub)]">{item.month}月・{p.done}/{p.total}</span>
                      </span>
                      <span aria-hidden="true" className="text-[var(--sub)]">›</span>
                    </button>
                  );
                })}
              </section>
            )}
          </>
        )}
      </main>
      {opened && <ItemSheet key={opened.id} item={opened} ie={ie} onClose={() => setOpenId(null)} />}
    </>
  );
}
