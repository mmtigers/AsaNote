"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { BackBar } from "@/components/BackBar";
import { DreamNotFound } from "@/components/DreamNotFound";
import { FulfillForm } from "@/components/FulfillForm";
import { OfflineUnavailable } from "@/components/OfflineBand";
import { SignInPrompt } from "@/components/SignInPrompt";
import { useDreamBoard } from "@/lib/useDreamBoard";
import { useDreamMedia } from "@/lib/useDreamMedia";

// 叶った画面(/fulfill?id=<ゆめの id>。docs/SPEC.md §7.1)。叶ったゆめなら「感想を直す」画面になる(§11 Y40)。
// 写真はゆめの写真と合わせて5枚までなので、保存済みの写真を読んでから入力を出す。
function FulfillPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const { loading, signedIn, offline, me, dreams, today, error } = useDreamBoard();
  const dream = dreams.find((d) => d.id === id);
  const { media, error: mediaError } = useDreamMedia(dream ? id : "");
  const fulfilledCount = dreams.filter((d) => d.fulfilledOn && d.id !== id).length;
  const backHref = id ? `/item?id=${id}` : "/";

  return (
    <>
      {/* 「もどる」は画面の下に固定する(足す・直す画面と同じ。AppBottomNav はこの画面では隠す。#584)。 */}
      <AppHeader>
        <p className="text-[15px] font-bold">{dream?.fulfilledOn ? "感想を直す" : "叶った!"}</p>
      </AppHeader>
      {loading || (dream && media === null) ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SkeletonGroup className="flex flex-col gap-3">
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-64 w-full rounded-2xl" />
            </SkeletonGroup>
          </main>
          <BackBar backHref={backHref} />
        </>
      ) : !signedIn ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SignInPrompt message="叶ったことにするには、ログインしてください。" />
          </main>
          <BackBar backHref={backHref} />
        </>
      ) : offline ? (
        <OfflineUnavailable backHref={backHref} />
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : mediaError || !media ? (
        <DreamNotFound error={mediaError ?? "写真の読み込みに失敗しました。通信を確かめて、開き直してください。"} />
      ) : (
        <FulfillForm key={dream.id} dream={dream} media={media} me={me} today={today} fulfilledCount={fulfilledCount} backHref={backHref} />
      )}
    </>
  );
}

export default function FulfillPage() {
  return (
    <Suspense fallback={null}>
      <FulfillPageContent />
    </Suspense>
  );
}
