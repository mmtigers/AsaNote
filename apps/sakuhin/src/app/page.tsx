"use client";

import Link from "next/link";
import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useSessionValue } from "@note/core/platform/sessionState";
import { AppHeader } from "@/components/AppHeader";
import { SignInPrompt } from "@/components/SignInPrompt";
import { ChildPills } from "@/components/gallery/ChildPills";
import { MuseumWall } from "@/components/gallery/MuseumWall";
import { WorkGrid } from "@/components/gallery/WorkGrid";
import { useSelectedProfile } from "@/components/gallery/useGallerySelection";
import { updateWork, type Work } from "@/lib/db/works";
import { FRAMES, frameLabel, type FrameStyle } from "@/constants/works";
import { filterByFrame, groupIntoRooms, sortWorks, type SortOrder } from "@/lib/rooms";
import { roomAgeRange } from "@/lib/age";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useWorks } from "@/lib/useWorks";
import { APP_ID } from "@/lib/appConfig";

const FEATURED = "featured";

// 部屋・並び順・額縁の絞り込みは、作品を開いて戻っても同じ条件で出すため sessionStorage に覚える(#550)。
// 同じタブでは戻る・再読み込みでも残り、新しいタブでは初期値(いちばん新しい部屋・新しい順・額縁はすべて)から。
const ROOM_KEY = `${APP_ID}:gallery:room`;
const ORDER_KEY = `${APP_ID}:gallery:order`;
const FRAME_KEY = `${APP_ID}:gallery:frame`;
// 部屋は年度か「お気に入り」。無くなった部屋は、下の activeKey がいちばん新しい部屋にする。
const isRoomKey = (v: string): v is string => v === FEATURED || /^\d{4}$/.test(v);
const isSortOrder = (v: string): v is SortOrder => v === "newest" || v === "oldest";
const isFrameStyle = (v: string): v is FrameStyle => FRAMES.some((f) => f.value === v);

// 部屋のタブ。選んでいる部屋に下線を引く。
const tab = (active: boolean) =>
  `-mb-px flex-none whitespace-nowrap border-b-2 px-0.5 py-2 text-[13px] font-bold ${
    active ? "border-[var(--accent)] text-[var(--ink)]" : "border-transparent text-[var(--sub)]"
  }`;

// 並べ替え・絞り込みの選択肢。美術館の壁の色(生成り・茶系)に合わせる。選んでいるものは濃い茶色で塗る。
const chip = (active: boolean) =>
  `inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold ${
    active ? "border-[var(--wall-ink)] bg-[var(--wall-ink)] text-[var(--wall-top)]" : "border-[var(--wall-rule)] bg-transparent text-[var(--wall-sub)]"
  }`;

// ホーム(美術館。docs/SPEC.md §5.1)。子どもごとの館の、部屋(年度)ごとの作品を額縁に入れて並べる。
export default function Home() {
  const { profiles, error: profileError, loadFailed: profilesLoadFailed, reload: reloadProfiles, authLoading, signedIn } = useChildProfiles();
  const { works, thumbUrls, error: worksError, offline, loadFailed: worksLoadFailed, reload } = useWorks();
  const { selected, select } = useSelectedProfile(profiles ?? []);
  const [roomKey, setRoomKey] = useSessionValue(ROOM_KEY, isRoomKey);
  // 並べ替え(新しい順・古い順)と額縁の絞り込み。部屋(年度)でもお気に入りでも同じ指定が効く。
  const [storedOrder, setStoredOrder] = useSessionValue(ORDER_KEY, isSortOrder);
  const order: SortOrder = storedOrder ?? "newest";
  // 既定の「新しい順」は覚えない(null に戻す)。
  const setOrder = (value: SortOrder) => setStoredOrder(value === "newest" ? null : value);
  const [frameFilter, setFrameFilter] = useSessionValue(FRAME_KEY, isFrameStyle);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  // 通信できずに前回の内容を出しているときの知らせは、エラーではないので中立の帯で出す(ゆめノートの OfflineBand と同じ形。#522)。
  const alertError = favoriteError ?? (offline ? null : worksError) ?? profileError;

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
          <SkeletonGroup>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-48 w-full" />
          </SkeletonGroup>
        ) : !signedIn ? (
          <>
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
              <p className="text-[15px] leading-relaxed">
                子どもが園や学校から持ち帰った絵や工作を、写真で「収蔵」して、額縁に入れて見返せるアプリです。
              </p>
            </section>
            <SignInPrompt message="作品を収蔵するには、ログインしてください。" />
          </>
        ) : profilesLoadFailed || worksLoadFailed ? (
          // まだ一度も読めていないときは、「まだ〜ありません」を出さない(#642)。
          <LoadFailed
            message={profilesLoadFailed ? profileError : worksError}
            onRetry={async () => {
              await Promise.all([reloadProfiles(), reload()]);
            }}
          />
        ) : !selected ? (
          <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] px-4 py-5 text-center">
            {profileError && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {profileError}
              </p>
            )}
            <p className="text-sm leading-relaxed text-[var(--sub)]">
              まだお子さまが登録されていません。「設定」から、お子さまを登録すると、その子の美術館ができます。
            </p>
            <Link href="/settings/children" className="self-center rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
              お子さまを登録する
            </Link>
          </section>
        ) : (
          <>
            <ChildPills profiles={profiles ?? []} selectedId={selected.id} onSelect={(id) => {
                select(id);
                setRoomKey(null);
              }} />
            {offline && worksError && (
              <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--sub)]">
                {worksError}
              </p>
            )}
            {alertError && (
              <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
                {alertError}
              </p>
            )}

            {childWorks.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-end gap-1 border-b border-[var(--line)]">
                  <div className="no-scrollbar flex min-w-0 flex-1 gap-4 overflow-x-auto px-1" role="group" aria-label="部屋">
                    {rooms.map((room) => (
                      <button
                        key={room.fiscalYear}
                        type="button"
                        aria-pressed={String(room.fiscalYear) === activeKey}
                        onClick={() => {
                          setRoomKey(String(room.fiscalYear));
                        }}
                        className={tab(String(room.fiscalYear) === activeKey)}
                      >
                        {room.name}
                      </button>
                    ))}
                    <button type="button" aria-pressed={activeKey === FEATURED} onClick={() => {
                        setRoomKey(FEATURED);
                      }} className={tab(activeKey === FEATURED)}>
                      ⭐ お気に入り
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="並べ替え・絞り込み"
                    aria-expanded={filtersOpen}
                    aria-controls="gallery-filters"
                    onClick={() => setFiltersOpen((open) => !open)}
                    className={`relative mb-1 grid h-9 w-9 flex-none place-items-center rounded-full border border-[var(--wall-rule)] text-[var(--wall-sub)] after:absolute after:-inset-1 ${filtersOpen ? "bg-[var(--wall-top)]" : ""}`}
                  >
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                      <circle cx="16" cy="7" r="2" />
                      <circle cx="10" cy="17" r="2" />
                    </svg>
                    {/* 並べ替え・絞り込みを既定から変えているときの印 */}
                    {(order !== "newest" || frameFilter) && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg)] bg-[#c9a453]" />}
                  </button>
                </div>
                <p className="px-1 text-xs font-bold text-[var(--sub)]">
                  {activeKey === FEATURED ? "お気に入りの作品" : activeRoom ? `${activeRoom.fiscalYear}年度` : ""} ・ {order === "newest" ? "新しい順" : "古い順"}
                  {frameFilter ? ` ・ ${frameLabel(frameFilter)}の額縁` : ""}
                </p>
                {filtersOpen && (
                  <div id="gallery-filters" className="flex flex-col gap-2 rounded-2xl border border-[var(--wall-rule)]/60 bg-[var(--wall-top)] px-3.5 py-3" aria-label="並べ替えと絞り込み">
                    <div className="flex gap-2" role="group" aria-label="並べ替え">
                      <button type="button" aria-pressed={order === "newest"} onClick={() => setOrder("newest")} className={chip(order === "newest")}>
                        新しい順
                      </button>
                      <button type="button" aria-pressed={order === "oldest"} onClick={() => setOrder("oldest")} className={chip(order === "oldest")}>
                        古い順
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="額縁で絞り込む">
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
                )}
              </div>
            )}

            {/* 壁は画面の幅いっぱい(main の左右の余白の外まで)。下は、下のタブの裏まで続ける。 */}
            <div className="-mx-4 -mb-6">
              <MuseumWall
                title={activeKey === FEATURED ? "お気に入りの作品" : (activeRoom?.name ?? "準備中")}
                subtitle={
                  activeKey !== FEATURED && activeRoom
                    ? [`${activeRoom.fiscalYear}年度`, roomAgeRange(selected.birth_date, activeRoom.fiscalYear)].filter(Boolean).join(" ・ ")
                    : undefined
                }
              >
                <WorkGrid
                  works={sortWorks(filterByFrame(activeKey === FEATURED ? featuredWorks : (activeRoom?.works ?? []), frameFilter), order)}
                  thumbUrls={thumbUrls}
                  context={activeKey === FEATURED ? "featured" : "room"}
                  view={{ order, frame: frameFilter }}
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
            </div>
          </>
        )}

      </main>
    </>
  );
}
