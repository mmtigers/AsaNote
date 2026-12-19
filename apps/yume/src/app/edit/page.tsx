"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { BackBar } from "@/components/BackBar";
import { DreamForm } from "@/components/DreamForm";
import { DreamNotFound } from "@/components/DreamNotFound";
import { OfflineUnavailable } from "@/components/OfflineBand";
import { SignInPrompt } from "@/components/SignInPrompt";
import { useDreamBoard } from "@/lib/useDreamBoard";
import { useDreamMedia } from "@/lib/useDreamMedia";

// ゆめを直す画面(/edit?id=<ゆめの id>。docs/SPEC.md §6)。保存したら詳細へ戻る。
// 「もどる」は画面の下に固定する(AppBottomNav はこの画面では隠す)。
// 写真・リンクの変化も「保存」でまとめて反映する(§11 Y34)。
function EditPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const { loading, signedIn, offline, me, dreams, people, currentYear, error } = useDreamBoard();
  const dream = dreams.find((d) => d.id === id);
  // 保存済みの写真・リンクを読んでから入力を出す(読めないまま保存すると、写真の数などを正しく扱えないため)。
  const { media, error: mediaError } = useDreamMedia(dream ? id : "");
  const backHref = id ? `/item?id=${id}` : "/";

  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">ゆめを直す</p>
      </AppHeader>
      {loading || (dream && media === null) ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SkeletonGroup className="flex flex-col gap-3">
              <Skeleton className="h-36 w-full rounded-2xl" />
              <Skeleton className="h-64 w-full rounded-2xl" />
            </SkeletonGroup>
          </main>
          <BackBar backHref={backHref} />
        </>
      ) : !signedIn ? (
        <>
          <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
            <SignInPrompt message="ゆめを直すには、ログインしてください。" />
          </main>
          <BackBar backHref={backHref} />
        </>
      ) : offline ? (
        <OfflineUnavailable backHref={backHref} />
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : mediaError || !media ? (
        <DreamNotFound error={mediaError ?? "写真とリンクの読み込みに失敗しました。通信を確かめて、開き直してください。"} />
      ) : (
        <DreamForm
          key={dream.id}
          mode="edit"
          dreamId={dream.id}
          initial={{ title: dream.title, memo: dream.memo, label: dream.label, when: dream.when, color: dream.color, emoji: dream.emoji }}
          initialMedia={media}
          me={me}
          people={people}
          currentYear={currentYear}
          backHref={backHref}
        />
      )}
    </>
  );
}

export default function EditPage() {
  return (
    <Suspense fallback={null}>
      <EditPageContent />
    </Suspense>
  );
}
