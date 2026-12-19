"use client";

import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { BackBar } from "@/components/BackBar";
import { DreamForm } from "@/components/DreamForm";
import { OfflineUnavailable } from "@/components/OfflineBand";
import { SignInPrompt } from "@/components/SignInPrompt";
import type { DreamInput } from "@/lib/db/dreams";
import { UNDECIDED } from "@/lib/dreams";
import { useDreamBoard } from "@/lib/useDreamBoard";

const EMPTY_DREAM: DreamInput = { title: "", memo: "", label: "family", when: UNDECIDED, color: null, emoji: null };

// ゆめを足す画面(下のタブの「足す」。docs/SPEC.md §6)。足すのに必要なのはタイトルだけ。
// 「もどる」は画面の下に固定する(AppBottomNav はこの画面では隠す)。
export default function AddPage() {
  const { loading, signedIn, offline, me, people, currentYear } = useDreamBoard();
  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">ゆめを足す</p>
      </AppHeader>
      {loading ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SkeletonGroup className="flex flex-col gap-3">
              <Skeleton className="h-36 w-full rounded-2xl" />
              <Skeleton className="h-64 w-full rounded-2xl" />
            </SkeletonGroup>
          </main>
          <BackBar />
        </>
      ) : !signedIn ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SignInPrompt message="ゆめを足すには、ログインしてください。" />
          </main>
          <BackBar />
        </>
      ) : offline ? (
        <OfflineUnavailable backHref="/" />
      ) : (
        <DreamForm mode="new" initial={EMPTY_DREAM} me={me} people={people} currentYear={currentYear} />
      )}
    </>
  );
}
