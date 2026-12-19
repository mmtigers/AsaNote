"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { BackHeader } from "@note/core/platform/components/BackHeader";
import { AppHeader } from "@/components/AppHeader";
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

  return (
    <>
      <BackHeader frame={AppHeader} title={dream?.fulfilledOn ? "感想を直す" : "叶った!"} backHref={id ? `/item?id=${id}` : "/"} />
      {loading || (dream && media === null) ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </SkeletonGroup>
        </main>
      ) : !signedIn ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SignInPrompt message="叶ったことにするには、ログインしてください。" />
        </main>
      ) : offline ? (
        <OfflineUnavailable backHref={id ? `/item?id=${id}` : "/"} />
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : mediaError || !media ? (
        <DreamNotFound error={mediaError ?? "写真の読み込みに失敗しました。通信を確かめて、開き直してください。"} />
      ) : (
        <FulfillForm key={dream.id} dream={dream} media={media} me={me} today={today} fulfilledCount={fulfilledCount} />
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
