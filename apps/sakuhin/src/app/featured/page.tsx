"use client";

import { Skeleton } from "@note/core/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { ChildPills } from "@/components/gallery/ChildPills";
import { WorkGrid } from "@/components/gallery/WorkGrid";
import { useSelectedProfile } from "@/components/gallery/useGallerySelection";
import { sortNewestFirst } from "@/lib/rooms";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useWorks } from "@/lib/useWorks";

// 常設展(docs/SPEC.md §5.7)。常設展の印を付けた作品を、年度を問わず集めた部屋。子どもごと。
export default function FeaturedPage() {
  const { profiles, authLoading, signedIn } = useChildProfiles();
  const { works, thumbUrls, error } = useWorks();
  const { selected, select } = useSelectedProfile(profiles ?? []);
  const loading = authLoading || (signedIn && (profiles === null || works === null));
  const featured = selected && works ? sortNewestFirst(works.filter((w) => w.childId === selected.id && w.isFeatured)) : [];

  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">⭐ {selected ? `${selected.name}の常設展` : "常設展"}</p>
      </AppHeader>
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-6">
        {loading ? (
          <Skeleton className="h-48 w-full" />
        ) : !signedIn ? (
          <SignInPrompt message="常設展を見るには、ログインしてください。" />
        ) : !selected ? (
          <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm text-[var(--sub)]">「共有」から、お子さまを登録してください。</p>
        ) : (
          <>
            <ChildPills profiles={profiles ?? []} selectedId={selected.id} onSelect={select} />
            {error && (
              <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
                {error}
              </p>
            )}
            <p className="px-0.5 text-[13px] leading-relaxed text-[var(--sub)]">お気に入りの作品を、年度を問わず集めた部屋です。収蔵するときに「常設展に飾る」をオンにすると、ここに並びます。</p>
            <WorkGrid works={featured} thumbUrls={thumbUrls} birthDate={selected.birth_date} context="featured" emptyMessage="常設展に飾った作品は、まだありません。" />
          </>
        )}
      </main>
    </>
  );
}
