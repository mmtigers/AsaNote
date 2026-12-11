"use client";

import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// きょう(ホーム。docs/SPEC.md §5)。いまは空の画面だけ。「今日、なに観た?」は、実装タスク #5 で足す。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  const { session, loading } = useAuth();

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        {loading ? (
          <Skeleton className="h-40 w-full rounded-2xl" />
        ) : !session ? (
          <SignInPrompt message="えいがノートは、観たい映画をためて、観たら記録に残すアプリです。家族と共有できるよう、使うにはログインしてください。" />
        ) : (
          <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-5 text-sm leading-relaxed text-[var(--sub)]">
            今日、なに観た? ここから記録できるようになります(準備中)。
          </p>
        )}
      </main>
    </>
  );
}
