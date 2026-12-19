"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { BackHeader } from "@note/core/platform/components/BackHeader";
import { AppHeader } from "@/components/AppHeader";
import { CommentSection } from "@/components/CommentSection";
import { DreamDetail } from "@/components/DreamDetail";
import { DreamNotFound } from "@/components/DreamNotFound";
import { OfflineBand } from "@/components/OfflineBand";
import { SignInPrompt } from "@/components/SignInPrompt";
import { mediaFailureMessage } from "@/lib/saveDreamMedia";
import { useDreamBoard } from "@/lib/useDreamBoard";
import { useDreamComments } from "@/lib/useDreamComments";
import { useDreamMedia } from "@/lib/useDreamMedia";

// ゆめの詳細(/item?id=<ゆめの id>。docs/SPEC.md §6)。見られるかどうかはサーバー(RLS)が決める。
function ItemPageContent() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const { loading, signedIn, offline, me, dreams, people, names, currentYear, error, reload } = useDreamBoard();
  const dream = dreams.find((d) => d.id === id);
  const { media, error: mediaError, reload: reloadMedia } = useDreamMedia(dream ? id : "");
  const { loaded: comments, error: commentsError, reload: reloadComments } = useDreamComments(dream ? id : "");
  // 保存のあとに開いたとき、写真・リンクの一部を保存できなかったら、その数が付いてくる(§11 Y37)。
  const notice = mediaFailureMessage(
    { photoFailed: Number(params.get("photoFailed")) || 0, linkFailed: Number(params.get("linkFailed")) || 0 },
    params.get("from") === "fulfill" ? "fulfill" : "dream",
  );

  return (
    <>
      <BackHeader
        frame={AppHeader}
        title={dream?.title ?? "ゆめ"}
        action={
          dream && !offline && (
            <Link href={`/edit?id=${dream.id}`} className="flex-none p-1 text-[13px] text-[var(--sub)] underline">
              直す
            </Link>
          )
        }
      />
      {loading ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-64 w-full rounded-2xl" />
          </SkeletonGroup>
        </main>
      ) : !signedIn ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SignInPrompt message="ゆめを見るには、ログインしてください。" />
        </main>
      ) : !dream ? (
        <DreamNotFound error={error} />
      ) : (
        <DreamDetail
          key={dream.id}
          dream={dream}
          people={people}
          names={names}
          me={me}
          media={media}
          mediaError={mediaError}
          notice={notice}
          banner={<OfflineBand onRetry={() => void reload()} />}
          onChanged={async () => {
            await reload();
            reloadMedia();
          }}
          comments={
            <CommentSection
              itemId={dream.id}
              me={me}
              names={names}
              currentYear={currentYear}
              loaded={comments}
              error={commentsError}
              reload={reloadComments}
            />
          }
        />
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
