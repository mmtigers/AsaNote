"use client";

import Link from "next/link";
import { useState } from "react";
import { Skeleton } from "@note/core/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { ChildPills } from "@/components/gallery/ChildPills";
import { WorkGrid } from "@/components/gallery/WorkGrid";
import { useSelectedProfile } from "@/components/gallery/useGallerySelection";
import { releases } from "@/data/releases";
import { formatAge } from "@/lib/age";
import { museumNameOf } from "@/lib/db/childProfiles";
import { groupIntoRooms, sortNewestFirst } from "@/lib/rooms";
import { todayString } from "@/lib/today";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useWorks } from "@/lib/useWorks";

const KEEP = "keep";

const pill = (active: boolean) =>
  `flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
    active ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
  }`;

// ホーム(美術館。docs/SPEC.md §5.1)。子どもごとの館の、部屋(年度)ごとの作品を額縁に入れて並べる。
export default function Home() {
  const { profiles, error: profileError, authLoading, signedIn } = useChildProfiles();
  const { works, thumbUrls, error: worksError } = useWorks();
  const { selected, select } = useSelectedProfile(profiles ?? []);
  const [roomKey, setRoomKey] = useState<string | null>(null);
  const today = todayString();

  const loading = authLoading || (signedIn && (profiles === null || works === null));
  const childWorks = selected && works ? works.filter((w) => w.childId === selected.id) : [];
  const rooms = groupIntoRooms(childWorks, selected?.birth_date);
  const keepWorks = sortNewestFirst(childWorks.filter((w) => w.keepOriginal));
  // 選んだ部屋が無くなった(子どもを切り替えた)ときは、いちばん新しい部屋にする。
  const activeKey = roomKey === KEEP || rooms.some((r) => String(r.fiscalYear) === roomKey) ? roomKey : rooms[0] ? String(rooms[0].fiscalYear) : null;
  const activeRoom = rooms.find((r) => String(r.fiscalYear) === activeKey);
  const thisMonth = childWorks.filter((w) => w.madeOn.slice(0, 7) === today.slice(0, 7)).length;

  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">〜おうちの美術館〜</p>
      </AppHeader>

      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-6">
        {loading ? (
          <>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-48 w-full" />
          </>
        ) : !signedIn ? (
          <>
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
              <p className="text-[15px] leading-relaxed">
                子どもが園や学校から持ち帰った絵や工作を、写真で「収蔵」して、額縁に入れて見返せるアプリです。
              </p>
            </section>
            <SignInPrompt message="作品を収蔵するには、ログインしてください。" />
          </>
        ) : !selected ? (
          <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] px-4 py-5 text-center">
            {profileError && (
              <p role="alert" className="text-sm text-[var(--holiday)]">
                {profileError}
              </p>
            )}
            <p className="text-sm leading-relaxed text-[var(--sub)]">
              まだお子さまが登録されていません。「共有」から、お子さまを登録すると、その子の美術館ができます。
            </p>
            <Link href="/group" className="self-center rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
              お子さまを登録する
            </Link>
          </section>
        ) : (
          <>
            <ChildPills profiles={profiles ?? []} selectedId={selected.id} onSelect={(id) => {
                select(id);
                setRoomKey(null);
              }} />
            {(worksError ?? profileError) && (
              <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
                {worksError ?? profileError}
              </p>
            )}

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-[var(--accent-soft)] text-xl">
                  🖼️
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold">{museumNameOf(selected)}</h2>
                  <p className="text-[13px] text-[var(--sub)]">
                    {selected.name}
                    {selected.birth_date ? ` ・ いま ${formatAge(selected.birth_date, today)}` : ""}
                  </p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[
                  ["収蔵した作品", childWorks.length],
                  ["今月", thisMonth],
                  ["実物保管", keepWorks.length],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-[var(--surface-2)] px-1.5 py-2">
                    <dd className="text-lg font-bold tabular-nums">{value}</dd>
                    <dt className="text-[11px] text-[var(--sub)]">{label}</dt>
                  </div>
                ))}
              </dl>
            </section>

            {childWorks.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="部屋">
                {rooms.map((room) => (
                  <button
                    key={room.fiscalYear}
                    type="button"
                    aria-pressed={String(room.fiscalYear) === activeKey}
                    onClick={() => setRoomKey(String(room.fiscalYear))}
                    className={pill(String(room.fiscalYear) === activeKey)}
                  >
                    {room.name}
                    <small className="ml-1 text-[11px] font-medium opacity-80">{room.works.length}</small>
                  </button>
                ))}
                <button type="button" aria-pressed={activeKey === KEEP} onClick={() => setRoomKey(KEEP)} className={pill(activeKey === KEEP)}>
                  実物保管<small className="ml-1 text-[11px] font-medium opacity-80">{keepWorks.length}</small>
                </button>
              </div>
            )}

            {childWorks.length > 0 && (
              <p className="px-0.5 text-[13px] font-bold text-[var(--sub)]">
                {activeKey === KEEP ? "実物も手元に残している作品" : activeRoom ? `${activeRoom.fiscalYear}年度 ・ 新しい順` : ""}
              </p>
            )}

            <WorkGrid
              works={activeKey === KEEP ? keepWorks : (activeRoom?.works ?? [])}
              thumbUrls={thumbUrls}
              birthDate={selected.birth_date}
              context={activeKey === KEEP ? "keep" : "room"}
              emptyMessage={
                childWorks.length === 0
                  ? "まだ作品がありません。「収蔵する」から、最初の作品を飾りましょう。"
                  : "実物保管の印を付けた作品は、まだありません。"
              }
            />

            <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10">
              <Link href="/collect" className="block rounded-full bg-[var(--accent)] py-3.5 text-center text-base font-bold text-[var(--accent-ink)] shadow-lg">
                📷 作品を収蔵する
              </Link>
            </div>
          </>
        )}

        <Link href="/updates" className="self-start text-xs text-[var(--accent)] underline underline-offset-2">
          更新履歴(v{releases[0]?.version})
        </Link>
      </main>
    </>
  );
}
