"use client";

import type { ReactNode } from "react";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useEiga } from "@/lib/EigaProvider";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// 4つのタブ共通の枠: ヘッダー・お知らせ・ログイン案内・読み込み中・エラー。
export function Screen({ children, notice }: { children: ReactNode; notice?: boolean }) {
  const { session, loading } = useAuth();
  const { ready, loadFailed, error, reload } = useEiga();
  const lastSeenVersion = useLastSeenVersion();
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        {notice && <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />}
        {loading || (session && !ready) ? (
          <SkeletonGroup>
            <Skeleton className="h-40 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !session ? (
          <SignInPrompt message="えいがノートは、観たい映画をためて、観たら記録に残すアプリです。家族と共有できるよう、使うにはログインしてください。" />
        ) : loadFailed ? (
          // まだ一度も読めていないときは、空の一覧(「まだありません」)を出さない(#529)。
          <LoadFailed message={error} onRetry={reload} />
        ) : (
          <>
            {error && (
              <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
                {error}{" "}
                <button type="button" className="underline" onClick={() => void reload()}>
                  読み直す
                </button>
              </p>
            )}
            {children}
          </>
        )}
      </main>
    </>
  );
}
