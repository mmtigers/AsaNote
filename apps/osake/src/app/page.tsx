"use client";

import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// 好み(ホーム。docs/SPEC.md §5)。いまは空の画面だけ。好みの地図は、実装タスク #5 で足す。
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
          <SignInPrompt message="お酒ノートは、飲んだお酒を1杯ずつ残して、自分の好みが見えてくるアプリです。家族と共有できるよう、使うにはログインしてください。" />
        ) : (
          <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-5 text-sm leading-relaxed text-[var(--sub)]">
            「また飲みたい」が3本たまると、好みのあたりが見えてきます。
          </p>
        )}
      </main>
    </>
  );
}
