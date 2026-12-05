"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@note/core/platform/components/Skeleton";
import { BackHeader } from "@/components/BackHeader";
import { DreamDetail } from "@/components/DreamDetail";
import { DreamNotFound } from "@/components/DreamNotFound";
import { SignInPrompt } from "@/components/SignInPrompt";
import { useDreamBoard } from "@/lib/useDreamBoard";

// ゆめの詳細(/item?id=<ゆめの id>。docs/SPEC.md §6)。見られるかどうかはサーバー(RLS)が決める。
function ItemPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const { loading, signedIn, me, dreams, people, names, error } = useDreamBoard();
  const dream = dreams.find((d) => d.id === id);

  return (
    <>
      <BackHeader
        title={dream?.title ?? "ゆめ"}
        action={
          dream && (
            <Link href={`/edit?id=${dream.id}`} className="flex-none p-1 text-[13px] text-[var(--sub)] underline">
              直す
            </Link>
          )
        }
      />
      {loading ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <Skeleton className="h-64 w-full rounded-2xl" />
        </main>
      ) : !signedIn ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SignInPrompt message="ゆめを見るには、ログインしてください。" />
        </main>
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : (
        <DreamDetail key={dream.id} dream={dream} people={people} names={names} me={me} />
      )}
    </>
  );
}

export default function ItemPage() {
  return (
    <Suspense fallback={null}>
      <ItemPageContent />
    </Suspense>
  );
}
