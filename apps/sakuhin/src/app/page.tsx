"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { reportHandledError } from "@note/core/clientErrors";
import { Skeleton } from "@note/core/components/Skeleton";
import { describeErrorForUser } from "@note/core/errors";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { ChildPills } from "@/components/gallery/ChildPills";
import { MuseumWall, type DoorVariant } from "@/components/gallery/MuseumWall";
import { WorkGrid } from "@/components/gallery/WorkGrid";
import { useSelectedProfile } from "@/components/gallery/useGallerySelection";
import { museumNameOf } from "@/lib/db/childProfiles";
import { hasEnteredMuseum, markMuseumEntered } from "@/lib/museumEntry";
import { updateWork, type Work } from "@/lib/db/works";
import { FRAMES, frameLabel, type FrameStyle } from "@/constants/works";
import { filterByFrame, groupIntoRooms, sortWorks, type SortOrder } from "@/lib/rooms";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useWorks } from "@/lib/useWorks";

const FEATURED = "featured";

const pill = (active: boolean) =>
  `flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
    active ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
  }`;

const chip = (active: boolean) =>
  `flex-none whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold ${
    active ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--sub)]"
  }`;

// ホーム(美術館。docs/SPEC.md §5.1)。子どもごとの館の、部屋(年度)ごとの作品を額縁に入れて並べる。
export default function Home() {
  const { profiles, error: profileError, authLoading, signedIn } = useChildProfiles();
  const { works, thumbUrls, error: worksError, reload } = useWorks();
  const { selected, select } = useSelectedProfile(profiles ?? []);
  const [roomKey, setRoomKey] = useState<string | null>(null);
  // 並べ替え(新しい順・古い順)と額縁の絞り込み。部屋(年度)でもお気に入りでも同じ指定が効く。
  const [order, setOrder] = useState<SortOrder>("newest");
  const [frameFilter, setFrameFilter] = useState<FrameStyle | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  // 壁の扉の演出(§5.1)。館に入った最初の1回・館の切り替え = full、部屋の切り替え = short。
  const [door, setDoor] = useState<{ id: number; variant: DoorVariant } | null>(null);
  const openDoor = (variant: DoorVariant) => setDoor((d) => ({ id: (d?.id ?? 0) + 1, variant }));
  const hasMuseum = Boolean(selected);
  useEffect(() => {
    if (!hasMuseum || hasEnteredMuseum()) return;
    markMuseumEntered();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 館が初めて表示されたときに1回だけ、扉の演出を始める
    setDoor((d) => ({ id: (d?.id ?? 0) + 1, variant: "full" }));
  }, [hasMuseum]);

  // 額縁の右上の☆(お気に入りのオン・オフ)。保存できたら一覧を読み直す。
  async function toggleFavorite(work: Work) {
    setFavoriteError(null);
    setPendingIds((ids) => new Set(ids).add(work.id));
    try {
      await updateWork(work.id, { isFeatured: !work.isFeatured });
      await reload();
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/toggle-favorite", e);
      setFavoriteError(describeErrorForUser(e, "お気に入りを変えられませんでした"));
    } finally {
      setPendingIds((ids) => {
        const next = new Set(ids);
        next.delete(work.id);
        return next;
      });
    }
  }

  const loading = authLoading || (signedIn && (profiles === null || works === null));
  const childWorks = selected && works ? works.filter((w) => w.childId === selected.id) : [];
  const rooms = groupIntoRooms(childWorks, selected?.birth_date);
  const featuredWorks = childWorks.filter((w) => w.isFeatured);
  // 選んだ部屋が無くなった(子どもを切り替えた)ときは、いちばん新しい部屋にする。
  const activeKey = roomKey === FEATURED || rooms.some((r) => String(r.fiscalYear) === roomKey) ? roomKey : rooms[0] ? String(rooms[0].fiscalYear) : null;
  const activeRoom = rooms.find((r) => String(r.fiscalYear) === activeKey);

  return (
    <>
      <AppHeader />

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
              まだお子さまが登録されていません。「設定」から、お子さまを登録すると、その子の美術館ができます。
            </p>
            <Link href="/settings/children" className="self-center rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
              お子さまを登録する
            </Link>
          </section>
        ) : (
          <>
            <ChildPills profiles={profiles ?? []} selectedId={selected.id} onSelect={(id) => {
                select(id);
                setRoomKey(null);
                openDoor("full");
              }} />
            {(favoriteError ?? worksError ?? profileError) && (
              <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
                {favoriteError ?? worksError ?? profileError}
              </p>
            )}

            {childWorks.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="部屋">
                {rooms.map((room) => (
                  <button
                    key={room.fiscalYear}
                    type="button"
                    aria-pressed={String(room.fiscalYear) === activeKey}
                    onClick={() => {
                      setRoomKey(String(room.fiscalYear));
                      openDoor("short");
                    }}
                    className={pill(String(room.fiscalYear) === activeKey)}
                  >
                    {room.name}
                  </button>
                ))}
                <button type="button" aria-pressed={activeKey === FEATURED} onClick={() => {
                    setRoomKey(FEATURED);
                    openDoor("short");
                  }} className={pill(activeKey === FEATURED)}>
                  ⭐ お気に入り
                </button>
              </div>
            )}

            <MuseumWall doorId={door?.id ?? null} doorVariant={door?.variant ?? "full"} museumName={museumNameOf(selected)} onDoorDone={() => setDoor(null)}>
            {childWorks.length > 0 && (
              <>
                <p className="px-0.5 text-[13px] font-bold text-[var(--sub)]">
                  {activeKey === FEATURED ? "お気に入りの作品" : activeRoom ? `${activeRoom.fiscalYear}年度` : ""} ・ {order === "newest" ? "新しい順" : "古い順"}
                  {frameFilter ? ` ・ ${frameLabel(frameFilter)}の額縁` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="並べ替えと絞り込み">
                  <div className="flex gap-1.5" role="group" aria-label="並べ替え">
                    <button type="button" aria-pressed={order === "newest"} onClick={() => setOrder("newest")} className={chip(order === "newest")}>
                      新しい順
                    </button>
                    <button type="button" aria-pressed={order === "oldest"} onClick={() => setOrder("oldest")} className={chip(order === "oldest")}>
                      古い順
                    </button>
                  </div>
                  <div className="flex gap-1.5" role="group" aria-label="額縁で絞り込む">
                    <button type="button" aria-pressed={frameFilter === null} onClick={() => setFrameFilter(null)} className={chip(frameFilter === null)}>
                      額縁: すべて
                    </button>
                    {FRAMES.map(({ value }) => (
                      <button key={value} type="button" aria-pressed={frameFilter === value} onClick={() => setFrameFilter(frameFilter === value ? null : value)} className={chip(frameFilter === value)}>
                        {frameLabel(value)}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <WorkGrid
              works={sortWorks(filterByFrame(activeKey === FEATURED ? featuredWorks : (activeRoom?.works ?? []), frameFilter), order)}
              thumbUrls={thumbUrls}
              birthDate={selected.birth_date}
              context={activeKey === FEATURED ? "featured" : "room"}
              onToggleFavorite={(work) => void toggleFavorite(work)}
              pendingIds={pendingIds}
              emptyMessage={
                childWorks.length === 0
                  ? "まだ作品がありません。下の「収蔵する」から、最初の作品を飾りましょう。"
                  : frameFilter
                    ? `${frameLabel(frameFilter)}の額縁の作品は、ここにはありません。`
                    : "お気に入りの作品は、まだありません。作品の額縁の右上の☆をオンにすると、ここに並びます。"
              }
            />
            </MuseumWall>
          </>
        )}

      </main>
    </>
  );
}
