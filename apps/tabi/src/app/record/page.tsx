"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { AppHeader } from "@/components/AppHeader";
import { BackBar, PrimaryButton } from "@/components/BackBar";
import { ErrorNote } from "@/components/ErrorNote";
import { PlaceFields } from "@/components/PlaceFields";
import { PlaceSearch } from "@/components/PlaceSearch";
import { SignInPrompt } from "@/components/SignInPrompt";
import { StampResult } from "@/components/StampResult";
import { suggestPlaces } from "@/lib/places";
import { MAX_PHOTOS, draftForPlace, draftFromWanted, newDraft, type RecordDraft } from "@/lib/record";
import { useTabi, type RecordIds, type RecordResult } from "@/lib/TabiProvider";
import { RATING_LABELS, WITH_WHOM_LABELS, type Rating, type WithWhom } from "@/lib/types";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";
const chipCls = (on: boolean) =>
  `rounded-[10px] border px-3 py-2 text-sm font-bold ${on ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)]"}`;

// 記録(登録のシート。docs/SPEC.md §5.3)。下に固定したバーに 左「← もどる」・右「保存する」。
function RecordInner() {
  const router = useRouter();
  const params = useSearchParams();
  const tabi = useTabi();
  const placeParam = params.get("place");
  const fromParam = params.get("from");
  const initial = useMemo<RecordDraft>(() => {
    const target = tabi.places.find((p) => p.id === (placeParam ?? fromParam));
    if (target && fromParam && target.wanted) return draftFromWanted(target, tabi.today);
    if (target && placeParam) return draftForPlace(target, tabi.today);
    return newDraft(tabi.today);
    // 開いたときの一度だけ決める(入力中に一覧が読み直されても、入力を上書きしない)。
    // 日付が変わったら、まだ何も入力していないときの既定の日付だけ今日に合わせる(入力後は edit が優先。#488)。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabi.ready, tabi.today, placeParam, fromParam]);
  const [edit, setEdit] = useState<RecordDraft | null>(null);
  const d = edit ?? initial;
  const set = (patch: Partial<RecordDraft>) => setEdit({ ...d, ...patch });
  const [photos, setPhotos] = useState<File[]>([]);
  // 新しい場所・記録の id(保存をやり直しても同じ行になり、二重にならない。#487)。
  const [ids] = useState<RecordIds>(() => ({ placeId: crypto.randomUUID(), visitId: crypto.randomUUID() }));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<RecordResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fixedPlace = !!d.placeId || !!d.wantedId;
  const suggestions = fixedPlace ? [] : suggestPlaces(tabi.places, d.name);
  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  // 入力途中で「← もどる」・下のタブで離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514。写真は残せない)。
  const valuesDirty = edit !== null && JSON.stringify(edit) !== JSON.stringify(initial);
  const guard = useUnsavedChangesGuard(!saving && !result && (valuesDirty || photos.length > 0));
  const draftKey = tabi.ready && tabi.signedIn ? `tabi:record-draft:${placeParam ? `place:${placeParam}` : fromParam ? `from:${fromParam}` : "new"}` : null;
  const formDraft = useFormDraft(draftKey, d, { dirty: valuesDirty, isValid: isRecordDraft, onRestore: setEdit });

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const r = await tabi.record(d, photos, ids);
    setSaving(false);
    if (r) {
      formDraft.clear();
      setResult(r);
      try { navigator.vibrate?.(30); } catch { /* 振動できない端末では何もしない */ }
    }
  };

  const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-28">
        {!tabi.ready ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !tabi.signedIn ? (
          <SignInPrompt message="記録するには、ログインしてください。" />
        ) : (
          <>
            <h2 className="hand text-[21px]">{d.placeId ? "行った日を足す" : d.wantedId ? "行ってきた!" : "行った場所を記録"}</h2>
            <ErrorNote message={tabi.error} />
            {formDraft.restored && (
              <DraftResumeNotice
                message="前回の入力途中から再開しました(写真は選び直してください)。"
                onDiscard={() => {
                  setEdit(null);
                  formDraft.clear();
                }}
              />
            )}

            <section className="flex flex-col gap-2">
              {!fixedPlace && (
                <PlaceSearch
                  onPick={(g) => {
                    // 登録済みの同じ場所(同じ Google の場所ID)なら、その場所に行った日を足す。
                    const known = tabi.places.find((p) => p.gPlaceId === g.placeId && !p.wanted);
                    if (known) setEdit(draftForPlace(known, tabi.today));
                    else set({ placeId: null, gPlaceId: g.placeId, name: g.name, country: g.country, pref: g.pref, city: g.city });
                  }}
                />
              )}
              <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
                場所の名前
                <input
                  className={field}
                  value={d.name}
                  maxLength={80}
                  disabled={fixedPlace}
                  placeholder="例: 清水寺、海老名SA"
                  onChange={(e) => set({ name: e.target.value, placeId: null, gPlaceId: null })}
                />
              </label>
              {suggestions.length > 0 && (
                <ul aria-label="登録済みの場所" className="overflow-hidden rounded-xl border border-[var(--line)]">
                  {suggestions.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left last:border-b-0"
                        onClick={() => setEdit(draftForPlace(p, tabi.today))}
                      >
                        <span className="truncate font-bold">{p.name}</span>
                        <span className="text-[12px] text-[var(--sub)]">登録済み・行った日を足す</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <PlaceFields country={d.country} pref={d.pref} city={d.city} disabled={fixedPlace} heat onChange={(n) => set(n)} />
            </section>

            <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
              行った日
              <input type="date" className={field} value={d.visitedOn} max={tabi.today} onChange={(e) => set({ visitedOn: e.target.value })} />
            </label>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-[13px] text-[var(--sub)]">誰と <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]">任意</small></legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(WITH_WHOM_LABELS) as WithWhom[]).map((k) => (
                  <button key={k} type="button" aria-pressed={d.withWhom.includes(k)} className={chipCls(d.withWhom.includes(k))} onClick={() => set({ withWhom: toggle(d.withWhom, k) })}>
                    {WITH_WHOM_LABELS[k]}
                  </button>
                ))}
                {tabi.children.map((c) => (
                  <button key={c.id} type="button" aria-pressed={d.childIds.includes(c.id)} className={chipCls(d.childIds.includes(c.id))} onClick={() => set({ childIds: toggle(d.childIds, c.id) })}>
                    {c.nickname || c.name}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
              <span>ひとこと <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]">任意</small></span>
              <textarea className={field} rows={3} maxLength={500} value={d.memo} onChange={(e) => set({ memo: e.target.value })} />
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-[13px] text-[var(--sub)]">写真 <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]">任意</small></span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
                  e.target.value = "";
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={chipCls(false)} onClick={() => fileRef.current?.click()} disabled={photos.length >= MAX_PHOTOS}>📷 写真を足す</button>
                {photos.map((f, i) => (
                  <button key={`${f.name}-${i}`} type="button" className="rounded-[10px] bg-[var(--surface-2)] px-2 py-1 text-[12px]" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label={`${f.name}を外す`}>
                    {f.name.slice(0, 10)} ✕
                  </button>
                ))}
              </div>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-[13px] text-[var(--sub)]">どうだった? <small className="rounded-[6px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[12px] text-[var(--accent-text)]">必須</small></legend>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as Rating[]).map((r) => (
                  <button key={r} type="button" aria-pressed={d.rating === r} className={`${chipCls(d.rating === r)} h-12`} onClick={() => set({ rating: r })}>
                    {RATING_LABELS[r]}
                  </button>
                ))}
              </div>
            </fieldset>

            {tabi.inGroup && !d.placeId && (
              <label className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-3">
                <input type="checkbox" className="h-5 w-5" checked={d.shared} disabled={!!d.wantedId} onChange={(e) => set({ shared: e.target.checked })} />
                <span>
                  <b>家族にも見せる</b>
                  <span className="block text-[12px] text-[var(--sub)]">{d.wantedId ? "「行きたい」のときのまま、家族に見えます" : "あとから、場所の画面で切り替えられます"}</span>
                </span>
              </label>
            )}
          </>
        )}
      </main>
      {tabi.ready && tabi.signedIn && !result && (
        <BackBar onBack={() => guard.confirmLeave(back)}>
          <PrimaryButton onClick={() => void save()} disabled={saving}>{saving ? "保存中…" : "保存する"}</PrimaryButton>
        </BackBar>
      )}
      {result && tabi.me && (
        <StampResult
          result={result}
          me={tabi.me}
          onBook={() => router.replace("/book")}
          onClose={() => router.replace("/")}
        />
      )}
      {guard.dialog}
    </>
  );
}

function isRecordDraft(v: unknown): v is RecordDraft {
  const d = v as Partial<RecordDraft> | null;
  return !!d && typeof d.name === "string" && typeof d.visitedOn === "string" && typeof d.memo === "string" && Array.isArray(d.withWhom) && Array.isArray(d.childIds);
}

export default function RecordPage() {
  return (
    <Suspense fallback={null}>
      <RecordInner />
    </Suspense>
  );
}
