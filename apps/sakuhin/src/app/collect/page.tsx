"use client";

import Link from "next/link";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { CollectFlow } from "@/components/collect/CollectFlow";
import { useChildProfiles } from "@/lib/useChildProfiles";

// 作品の収蔵(docs/SPEC.md §5.2)。ログインと、お子さまの登録が要る。
export default function CollectPage() {
  const { profiles, error, authLoading, signedIn, userId } = useChildProfiles();

  if (!authLoading && signedIn && userId && profiles && profiles.length > 0) return <CollectFlow profiles={profiles} userId={userId} />;

  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">作品を収蔵する</p>
      </AppHeader>
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        {authLoading || (signedIn && profiles === null) ? (
          <SkeletonGroup>
            <Skeleton className="h-40 w-full" />
          </SkeletonGroup>
        ) : !signedIn ? (
          <SignInPrompt message="作品を収蔵するには、ログインしてください。" />
        ) : (
          <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] px-4 py-5 text-center">
            {error && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {error}
              </p>
            )}
            <p className="text-sm leading-relaxed text-[var(--sub)]">収蔵する前に、「設定」からお子さまを登録してください。お子さまごとに美術館ができます。</p>
            <Link href="/settings/children" className="self-center rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
              お子さまを登録する
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
