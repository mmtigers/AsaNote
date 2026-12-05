"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@note/core/platform/components/Skeleton";
import { BackHeader } from "@/components/BackHeader";
import { DreamForm } from "@/components/DreamForm";
import { DreamNotFound } from "@/components/DreamNotFound";
import { SignInPrompt } from "@/components/SignInPrompt";
import { useDreamBoard } from "@/lib/useDreamBoard";

// ゆめを直す画面(/edit?id=<ゆめの id>。docs/SPEC.md §6)。保存したら詳細へ戻る(風船は飛ばさない)。
function EditPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const { loading, signedIn, me, dreams, people, currentYear, error } = useDreamBoard();
  const dream = dreams.find((d) => d.id === id);

  return (
    <>
      <BackHeader title="ゆめを直す" backHref={id ? `/item?id=${id}` : "/"} />
      {loading ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </main>
      ) : !signedIn ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SignInPrompt message="ゆめを直すには、ログインしてください。" />
        </main>
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : (
        <DreamForm
          key={dream.id}
          mode="edit"
          dreamId={dream.id}
          initial={{ title: dream.title, memo: dream.memo, label: dream.label, when: dream.when, color: dream.color, emoji: dream.emoji }}
          me={me}
          people={people}
          currentYear={currentYear}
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
