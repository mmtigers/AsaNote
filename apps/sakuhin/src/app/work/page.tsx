"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { requestLeave } from "@note/core/platform/components/UnsavedChanges";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { WorkDetail } from "@/components/work/WorkDetail";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useWorks } from "@/lib/useWorks";
import { parseContext, parseListView, siblingsOf } from "@/lib/workSiblings";

// 作品の詳細(/work?id=<作品の id>&from=room|featured[&order=oldest][&frame=<額縁>]。docs/SPEC.md §5.5)。
// 見られるかどうかはサーバー(RLS)が決める。見られない・消された作品は「見つかりません」。
function WorkPageContent() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id") ?? "";
  const context = parseContext(params.get("from"));
  // 一覧で選んでいた並び順と額縁の絞り込み(#580)。前後の作品と「n / m」を、一覧と同じにする。
  const view = parseListView(params.get("order"), params.get("frame"));
  const { profiles, authLoading, signedIn } = useChildProfiles();
  const { works, thumbUrls, error, reload } = useWorks();
  const work = works?.find((w) => w.id === id);
  const loading = authLoading || (signedIn && (profiles === null || works === null));
  const backHref = "/";

  return (
    <>
      <AppHeader>
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const leave = () => (window.history.length > 1 ? router.back() : router.push(backHref));
              // 情報・写真を直している途中なら、確かめてから離れる(#514)。
              if (!requestLeave(leave)) leave();
            }}
            className="flex-none inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--sub)]"
          >
            ← もどる
          </button>
          <p className="truncate text-[15px] font-bold">{work ? work.title || "無題" : "作品"}</p>
        </div>
      </AppHeader>
      {loading ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-80 w-full" />
            <Skeleton className="h-28 w-full" />
          </SkeletonGroup>
        </main>
      ) : !signedIn ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <SignInPrompt message="作品を見るには、ログインしてください。" />
        </main>
      ) : !work || !works ? (
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm leading-relaxed text-[var(--sub)]">
            {error ?? "この作品は見つかりませんでした。削除されたか、見られなくなった可能性があります。"}
          </p>
          <Link href={backHref} className="self-center rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
            美術館へもどる
          </Link>
        </main>
      ) : (
        <WorkDetail
          key={work.id}
          work={work}
          siblings={siblingsOf(work, works, context, view)}
          context={context}
          view={view}
          profiles={profiles ?? []}
          onChanged={reload}
          fallbackUrl={thumbUrls.get(work.thumbPath)}
        />
      )}
    </>
  );
}

export default function WorkPage() {
  return (
    <Suspense fallback={null}>
      <WorkPageContent />
    </Suspense>
  );
}
