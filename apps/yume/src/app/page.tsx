"use client";

import { useEffect, useMemo, useState } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { useUndoableDelete } from "@note/core/platform/components/UndoableDelete";
import { describeErrorForUser } from "@note/core/platform/errors";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { useSessionValue } from "@note/core/platform/sessionState";
import { AppHeader } from "@/components/AppHeader";
import { DreamList } from "@/components/DreamList";
import { DreamSky } from "@/components/DreamSky";
import { OfflineBand } from "@/components/OfflineBand";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { FILTERS, filterDreams, fulfilledDreams, groupDreams, planSky, type DreamFilter } from "@/lib/dreams";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { useDreamBoard } from "@/lib/useDreamBoard";
import { commitDreamDelete, takeDreamDeleteHandoff } from "@/lib/pendingDreamDelete";
import { APP_ID } from "@/lib/appConfig";

// 「誰の夢か」の絞り込みは、ゆめを開いて戻っても同じ条件で出すため sessionStorage に覚える(#550)。
// 同じタブでは戻る・再読み込みでも残り、新しいタブでは「すべて」から。既定の「すべて」は覚えない。
const FILTER_KEY = `${APP_ID}:home:filter`;
const isDreamFilter = (v: string): v is DreamFilter => FILTERS.some((f) => f.value === v);

// ホーム(docs/SPEC.md §6)。上に空(風船)、その下に時期の区切りの見出しで並べたリスト。
// いちばん上の「誰の夢か」の絞り込みは、空とリストの両方に効く。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  const { loading, signedIn, me, dreams: allDreams, people, names, currentYear, error, reload } = useDreamBoard();
  // 詳細の画面で削除したゆめは、ここで「元に戻す」を出し、トーストが消えるまで本当の削除を待つ(#517)。
  const { hidden: deletedIds, remove: removeLater } = useUndoableDelete<string>();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  useEffect(() => {
    // 開発時の二重実行(StrictMode)で受け取ってすぐ確定しないよう、描画のあとで受け取る。
    const timer = setTimeout(() => {
      const request = takeDreamDeleteHandoff();
      if (!request) return;
      removeLater({
        key: request.id,
        message: `「${request.title}」を削除しました`,
        commit: () => commitDreamDelete(request),
        onError: (e) => {
          console.error(e);
          reportHandledError("delete/yume-item", e);
          setDeleteError(describeErrorForUser(e, "削除できませんでした。もう一度お試しください。"));
        },
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [removeLater]);
  const dreams = useMemo(() => allDreams.filter((d) => !deletedIds.has(d.id)), [allDreams, deletedIds]);
  const [storedFilter, setStoredFilter] = useSessionValue(FILTER_KEY, isDreamFilter);
  const filter: DreamFilter = storedFilter ?? "all";
  const setFilter = (value: DreamFilter) => setStoredFilter(value === "all" ? null : value);
  const [fulfilledOpen, setFulfilledOpen] = useState(false);

  const shown = useMemo(() => filterDreams(dreams, filter, me), [dreams, filter, me]);
  const plan = useMemo(() => planSky(shown, people, currentYear), [shown, people, currentYear]);
  const sections = useMemo(() => groupDreams(shown, people, currentYear), [shown, people, currentYear]);
  const fulfilled = useMemo(() => fulfilledDreams(shown), [shown]);
  const hasDreams = signedIn && !loading && dreams.length > 0;

  function openFulfilled() {
    if (fulfilled.length === 0) return;
    setFulfilledOpen(true);
    requestAnimationFrame(() => document.getElementById("fulfilled")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <>
      <AppHeader>
        {hasDreams && (
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="誰の夢か">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                // 選んでいる絞り込みは、塗り色に加えて濃い枠線でも分かるようにする(#528)。押せる高さは 44px(#527)。
                className="inline-flex min-h-11 flex-none items-center rounded-full border-2 border-transparent bg-[var(--surface-2)] px-3.5 text-[13px] font-bold whitespace-nowrap text-[var(--sub)] aria-pressed:border-[var(--ink)] aria-pressed:bg-[var(--accent-strong)] aria-pressed:text-[var(--accent-ink)]"
              >
                {f.name}
              </button>
            ))}
          </div>
        )}
      </AppHeader>
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        <OfflineBand onRetry={() => void reload()} />
        {(error || deleteError) && (
          <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
            {error ?? deleteError}
          </p>
        )}
        {loading ? (
          <SkeletonGroup>
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !signedIn ? (
          <SignInPrompt message="ゆめノートは、家族で「いつかやりたいこと」をメモして共有するアプリです。使うにはログインしてください。" />
        ) : dreams.length === 0 ? (
          !error && (
            <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-7 text-center text-sm leading-loose text-[var(--sub)]">
              まだゆめがありません。
              <br />
              下の <b className="text-[var(--accent-text)]">＋ 足す</b> から、いつかやりたいことを
              <br />
              ひとつ書いてみましょう。
            </p>
          )
        ) : (
          <>
            <DreamSky plan={plan} people={people} currentYear={currentYear} onOpenFulfilled={openFulfilled} />
            {shown.length === 0 ? (
              <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm text-[var(--sub)]">
                「{FILTERS.find((f) => f.value === filter)?.name}」のゆめは、まだありません。
              </p>
            ) : (
              <DreamList
                sections={sections}
                fulfilled={fulfilled}
                people={people}
                names={names}
                currentYear={currentYear}
                fulfilledOpen={fulfilledOpen}
                onFulfilledToggle={setFulfilledOpen}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}
