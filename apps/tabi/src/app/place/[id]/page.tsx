"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useToast } from "@note/core/platform/components/Toast";
import { AppHeader } from "@/components/AppHeader";
import { BackBar, PrimaryButton } from "@/components/BackBar";
import { ActionError } from "@note/core/platform/components/FormError";
import { PlaceFields } from "@/components/PlaceFields";
import { placeLabel } from "@/components/PlaceRow";
import { SignInPrompt } from "@/components/SignInPrompt";
import { Stamp } from "@/components/Stamp";
import { signedPhotoUrls } from "@/lib/db/places";
import { visitCount } from "@/lib/places";
import { MAX_WANT_NOTE } from "@/lib/record";
import { useTabi } from "@/lib/TabiProvider";
import { RATING_LABELS, WITH_WHOM_LABELS, type Rating } from "@/lib/types";

const fmt = (d: string) => d.replace(/-/g, "/");
const RATING_ICON: Record<Rating, string> = { 1: "💛", 2: "🙂", 3: "😐" };

// 場所を開いた画面(docs/SPEC.md §5.2)。行った日の記録・評価・写真・共有・消す。下のバーに 左「← もどる」・右「＋ もう一度記録」。
export default function PlacePage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const tabi = useTabi();
  const toast = useToast();
  const place = tabi.places.find((p) => p.id === id) ?? null;
  const mine = !!place && place.createdBy === tabi.me;
  const [confirm, setConfirm] = useState<null | { kind: "place" } | { kind: "visit"; id: string; last: boolean }>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", country: "JP", pref: null as string | null, city: null as string | null, wantNote: "" });

  const photoKey = useMemo(() => (place?.visits ?? []).flatMap((v) => v.photoPaths).sort().join("\n"), [place]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!photoKey) return;
    let cancelled = false;
    signedPhotoUrls(photoKey.split("\n")).then(
      (map) => { if (!cancelled) setUrls(map); },
      (e: unknown) => { console.error(e); reportHandledError("tabi/photo-urls", e); },
    );
    return () => { cancelled = true; };
  }, [photoKey]);

  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-28">
        {!tabi.ready ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !tabi.signedIn ? (
          <SignInPrompt message="ログインしてください。" />
        ) : !place ? (
          <p className="py-10 text-center text-sm text-[var(--sub)]">この場所は見つかりませんでした。消されたか、共有が止まったのかもしれません。</p>
        ) : (
          <>
            <ActionError message={tabi.error} />
            <section className="flex flex-col items-center gap-2 rounded-2xl bg-[var(--paper)] px-4 py-5 text-center">
              <Stamp place={place} me={tabi.me} size={140} />
              <h2 className="hand text-[22px]">{place.name}</h2>
              <p className="text-sm text-[var(--sub)]">
                {placeLabel(place)}
                {!place.wanted && `・${visitCount(place)}回`}
                {place.wanted && "・行きたい場所"}
              </p>
              {!mine && <p className="text-[12px] text-[var(--sub)]">{tabi.nameOf(place.createdBy)}が登録・共有している場所です</p>}
            </section>

            {mine && !place.wanted && tabi.inGroup && (
              <label className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-3">
                <input type="checkbox" className="h-5 w-5" checked={place.shared} onChange={async (e) => {
                  const shared = e.target.checked;
                  if (await tabi.toggleShared(place.id, shared)) toast(shared ? "家族に見せるようにしました" : "家族に見せるのをやめました");
                }} />
                <span><b>家族にも見せる</b><span className="block text-[12px] text-[var(--sub)]">やめると、家族からは見えなくなります(家族が付けた評価は残ります)</span></span>
              </label>
            )}

            {place.wanted && place.wantNote && <p className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm">🚩 {place.wantNote}</p>}

            <section aria-label="行った日の記録" className="flex flex-col">
              {place.visits.length === 0 && <p className="py-3 text-sm text-[var(--sub)]">まだ行った記録はありません。</p>}
              {place.visits.map((v) => {
                const myR = tabi.me ? v.ratings[tabi.me] : undefined;
                return (
                  <article key={v.id} className="flex flex-col gap-1.5 border-b border-[var(--line)] py-3 last:border-b-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <b>{fmt(v.visitedOn)}</b>
                      <span className="text-[12px] text-[var(--sub)]">{v.createdBy === tabi.me ? "自分" : tabi.nameOf(v.createdBy)}の記録</span>
                    </div>
                    {(v.withWhom.length > 0 || v.childIds.length > 0) && (
                      <p className="text-[13px] text-[var(--sub)]">
                        {[...v.withWhom.map((w) => WITH_WHOM_LABELS[w]), ...v.childIds.map((cid) => { const c = tabi.children.find((x) => x.id === cid); return c ? c.nickname || c.name : null; })].filter(Boolean).join("・")}
                      </p>
                    )}
                    {v.memo && <p className="whitespace-pre-wrap text-sm">{v.memo}</p>}
                    {v.photoPaths.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto">
                        {v.photoPaths.map((p) => urls.get(p) ? (
                          // eslint-disable-next-line @next/next/no-img-element -- 期限つきの署名URL。最適化の対象にしない
                          <img key={p} src={urls.get(p)} alt="" className="h-28 w-28 flex-none rounded-xl object-cover" />
                        ) : null)}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                      {Object.entries(v.ratings).map(([uid, r]) => (
                        <span key={uid} className="rounded-[6px] bg-[var(--surface-2)] px-2 py-0.5">
                          {uid === tabi.me ? "自分" : tabi.nameOf(uid)} {RATING_ICON[r]} {RATING_LABELS[r]}
                        </span>
                      ))}
                    </div>
                    {!place.wanted && (
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        {myR === undefined && <span className="text-[var(--sub)]">あなたの評価:</span>}
                        {([1, 2, 3] as Rating[]).map((r) => (
                          <button key={r} type="button" aria-pressed={myR === r} className={`min-h-11 rounded-[10px] border px-3 ${myR === r ? "border-[var(--accent)] bg-[var(--accent-soft)] font-bold" : "border-[var(--line)]"}`} onClick={async () => {
                            if (await tabi.rate(v.id, r)) toast(`評価を「${RATING_LABELS[r]}」にしました`);
                          }}>
                            {RATING_LABELS[r]}
                          </button>
                        ))}
                        {v.createdBy === tabi.me && (
                          <button type="button" className="ml-auto inline-flex min-h-11 items-center text-[var(--danger)] underline" onClick={() => setConfirm({ kind: "visit", id: v.id, last: place.visits.length === 1 })}>この記録を消す</button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </section>

            {mine && (
              <section className="flex flex-col gap-2">
                {editing ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3">
                    <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
                      場所の名前
                      <input className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </label>
                    <PlaceFields country={form.country} pref={form.pref} city={form.city} heat onChange={(n) => setForm({ ...form, ...n })} />
                    {place.wanted && (
                      // 行きたい場所だけ、行きたい理由も直せる(docs/SPEC.md §5.4。#621)
                      <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
                        <span>行きたい理由 <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]">任意</small></span>
                        <input className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]" value={form.wantNote} maxLength={MAX_WANT_NOTE} onChange={(e) => setForm({ ...form, wantNote: e.target.value })} />
                      </label>
                    )}
                    <div className="flex gap-2">
                      <button type="button" className="h-11 flex-1 rounded-xl border border-[var(--line)] font-bold" onClick={() => setEditing(false)}>やめる</button>
                      <button type="button" className="h-11 flex-1 rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]" onClick={async () => {
                        const { wantNote, ...rest } = form;
                        const input = place.wanted ? { ...rest, wantNote: wantNote.trim() || null } : rest;
                        if (await tabi.editPlace(place.id, input)) {
                          setEditing(false);
                          toast("直しました");
                        }
                      }}>直す</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="inline-flex min-h-11 items-center self-start text-sm text-[var(--accent-text)] underline" onClick={() => { setForm({ name: place.name, country: place.country, pref: place.pref, city: place.city, wantNote: place.wantNote ?? "" }); setEditing(true); }}>
                    {place.wanted ? "名前・場所・理由を直す" : "名前・場所を直す"}
                  </button>
                )}
              </section>
            )}

            {mine && (
              <button type="button" className="mt-6 inline-flex min-h-11 items-center self-center px-2 text-[12px] text-[var(--sub)] underline" onClick={() => setConfirm({ kind: "place" })}>
                この場所を消す
              </button>
            )}
          </>
        )}
      </main>
      <ConfirmDialog
        title={confirm?.kind === "place" && place?.wanted ? "行きたい場所を消しますか" : confirm?.kind === "place" || confirm?.last ? "場所を消しますか" : "記録を消しますか"}
        tone="danger"
        open={confirm !== null && place !== null}
        message={
          confirm?.kind === "place" && place?.wanted
            ? `行きたい場所「${place.name}」を消します。家族の「行きたい」の一覧からも消えます。`
            : confirm?.kind === "place"
            ? "場所ごと消します。この場所の全部の記録・写真・評価も一緒に消えます。"
            : confirm?.last
              ? "この場所の最後の記録なので、場所ごと消えます。"
              : "この日の記録だけを消します。"
        }
        confirmLabel="消す"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const c = confirm;
          setConfirm(null);
          if (!c || !place) return;
          if (c.kind === "place" || c.last) {
            const wanted = place.wanted;
            if (await tabi.removePlace(place.id)) {
              toast(wanted ? "行きたい場所を消しました" : "消しました");
              // 行きたい場所は、元の「行きたい」の一覧へ戻す(#621)
              router.replace(wanted ? "/want" : "/");
            }
          } else if (await tabi.removeVisit(c.id)) {
            toast("記録を消しました");
          }
        }}
      />
      {place && tabi.signedIn && (
        <BackBar onBack={back}>
          {place.wanted ? (
            <PrimaryButton onClick={() => router.push(`/record?from=${place.id}`)}>✓ 行った</PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => router.push(`/record?place=${place.id}`)}>＋ もう一度記録</PrimaryButton>
          )}
        </BackBar>
      )}
      {!place && tabi.ready && <BackBar onBack={back} />}
    </>
  );
}
