"use client";

import type { ReactNode } from "react";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { releases } from "@/data/releases";
import { useTabi } from "@/lib/TabiProvider";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// タブ共通の枠: ヘッダー・お知らせ・ログイン案内・読み込み中・エラー。
export function Screen({ children, notice }: { children: ReactNode; notice?: boolean }) {
  const { signedIn, ready, loadFailed, error, reload } = useTabi();
  const lastSeenVersion = useLastSeenVersion();
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        {notice && <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />}
        {!ready ? (
          <SkeletonGroup>
            <Skeleton className="h-40 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !signedIn ? (
          <SignInPrompt message="たびノートは、行った場所をスタンプにして残すアプリです。家族と共有できるよう、使うにはログインしてください。" />
        ) : loadFailed ? (
          // まだ一度も読めていないときは、空の一覧(「まだ場所がありません」)を出さない(#529)。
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
