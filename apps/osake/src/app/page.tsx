"use client";

import { useEffect, useMemo, useState } from "react";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { AppHeader } from "@/components/AppHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { BottomSheet as Sheet } from "@note/core/platform/components/Dialog";
import { SignInPrompt } from "@/components/SignInPrompt";
import { TasteLegend, TasteMap } from "@/components/TasteMap";
import { releases } from "@/data/releases";
import { takeRecordedKind } from "@/lib/flash";
import { KINDS, KIND_ICON, KIND_LABEL, RATING_LABEL, tasteText, type Kind } from "@/lib/kinds";
import { originText } from "@/lib/origins";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { likedRemaining, nearestToPreference, preferenceOf, tastePoints, type TastePoint } from "@/lib/taste";
import { useOsake } from "@/lib/useOsake";

// 好み(ホーム。docs/SPEC.md §5・§6)。種類の切り替え・好みのひとこと・好みの地図・いちばん好みに近い3本。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  const osake = useOsake();
  const [picked, setPicked] = useState<Kind | null>(null);
  const [flashKind, setFlashKind] = useState<Kind | null>(null);
  const [whoId, setWhoId] = useState<string | null>(null);
  const [selected, setSelected] = useState<TastePoint | null>(null);

  // 記録して戻ってきたら、記録したお酒の種類に切り替える(一度だけ)。「記録しました」は記録の画面が共通のトーストで出す(#524)。
  useEffect(() => {
    const kind = takeRecordedKind();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 画面をまたいだ種類を、戻ってきたときに一度だけ受け取る
    if (kind) setFlashKind(kind);
  }, []);

  const me = osake.me;
  const who = whoId && osake.people.some((p) => p.id === whoId) ? whoId : me;
  const latestKind = useMemo(() => {
    const mine = osake.tastings.filter((t) => t.createdBy === me).sort((a, b) => b.tastedOn.localeCompare(a.tastedOn) || b.createdAt.localeCompare(a.createdAt))[0];
    return osake.drinks.find((d) => d.id === mine?.drinkId)?.kind ?? null;
  }, [osake.drinks, osake.tastings, me]);
  const kind: Kind = picked ?? flashKind ?? latestKind ?? "sake";

  const points = useMemo(
    () => (who ? tastePoints(osake.drinks, osake.tastings, kind, who) : []),
    [osake.drinks, osake.tastings, kind, who],
  );
  const pref = useMemo(() => preferenceOf(points, kind), [points, kind]);
  const nearest = useMemo(() => (pref ? nearestToPreference(points, pref) : []), [points, pref]);
  const remaining = likedRemaining(points);
  const whoName = osake.people.find((p) => p.id === who)?.name ?? "自分";
  const isMe = who === me;

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-72 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="お酒ノートは、飲んだお酒を1杯ずつ残して、自分の好みが見えてくるアプリです。家族と共有できるよう、使うにはログインしてください。" />
        ) : osake.loadFailed ? (
          // まだ一度も読めていないときは、空の一覧(「まだ記録がありません」)を出さない(#529)。
          <LoadFailed message={osake.error} onRetry={osake.reload} />
        ) : (
          <>
            <ActionError message={osake.error} onRetry={osake.reloadNeeded ? osake.reload : undefined} />
            <div role="tablist" aria-label="種類" className="grid grid-cols-4 gap-1.5">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={k === kind}
                  onClick={() => setPicked(k)}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[10px] border px-1 text-[12px] leading-tight ${
                    k === kind ? "border-[var(--accent)] bg-[var(--accent-soft)] font-bold text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)]"
                  }`}
                >
                  <span aria-hidden className="text-base">{KIND_ICON[k]}</span>
                  <span>{KIND_LABEL[k]}</span>
                </button>
              ))}
            </div>

            {osake.inGroup && osake.people.length > 1 && (
              <div role="tablist" aria-label="人" className="flex flex-wrap gap-1.5">
                {osake.people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={p.id === who}
                    onClick={() => setWhoId(p.id)}
                    className={`min-h-[40px] rounded-[10px] border px-3 text-[13px] ${
                      p.id === who ? "border-[var(--accent)] bg-[var(--accent-soft)] font-bold text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)]"
                    }`}
                  >
                    {p.id === me ? "自分" : p.name}
                  </button>
                ))}
              </div>
            )}

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
              {pref ? (
                <p className="text-base font-bold">
                  {isMe ? "" : `${whoName}の`}{KIND_LABEL[kind]}は、{pref.text}が好き
                </p>
              ) : points.length === 0 ? (
                <p className="text-sm leading-relaxed text-[var(--sub)]">
                  {isMe ? `${KIND_LABEL[kind]}の記録はまだありません。「きろくする」で最初の1杯を残しましょう。` : `${whoName}の${KIND_LABEL[kind]}の記録は、まだ見えません。`}
                </p>
              ) : (
                <p className="text-sm leading-relaxed text-[var(--sub)]">
                  「また飲みたい」が、あと{remaining}本たまると、好みのあたりが見えてきます。
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <TasteMap kind={kind} points={points} pref={pref} onSelect={setSelected} />
              <div className="flex flex-col gap-1 px-1 pt-1">
                <p className="text-[12px] text-[var(--sub)]">点をタップすると、そのお酒が見えます。</p>
                <TasteLegend />
              </div>
            </section>

            {nearest.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="hand text-[21px] font-bold">いちばん「好み」に近い{KIND_LABEL[kind]}</h2>
                <ul className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                  {nearest.map((p) => (
                    <li key={p.drink.id}>
                      <button type="button" onClick={() => setSelected(p)} className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left last:border-b-0">
                        <span aria-hidden>{KIND_ICON[p.drink.kind]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{p.drink.name}</span>
                          <span className="block truncate text-[13px] text-[var(--sub)]">{tasteText(kind, p.tasting.axis, p.tasting.body)}</span>
                        </span>
                        <span aria-hidden className="text-[var(--sub)]">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      {selected && (
        <Sheet title={selected.drink.name} onClose={() => setSelected(null)}>
          <h2 className="text-lg font-bold">{selected.drink.name}</h2>
          <p className="mt-1 text-[13px] text-[var(--sub)]">
            {KIND_LABEL[selected.drink.kind]}
            {originText(selected.drink.origin) && `・${originText(selected.drink.origin)}`}
          </p>
          <p className="mt-3 text-sm">
            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[13px] font-bold text-[var(--accent-text)]">{RATING_LABEL[selected.tasting.rating]}</span>
            <span className="ml-2">{tasteText(selected.drink.kind, selected.tasting.axis, selected.tasting.body)}</span>
          </p>
          {selected.tasting.memo && <p className="mt-2 text-sm text-[var(--sub)]">{selected.tasting.memo}</p>}
          <button type="button" onClick={() => setSelected(null)} className="mt-5 h-[48px] w-full rounded-[12px] border border-[var(--line)] bg-[var(--surface)]">
            とじる
          </button>
        </Sheet>
      )}
    </>
  );
}
