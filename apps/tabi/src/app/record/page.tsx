"use client";

import { Suspense, useId, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Dialog } from "@note/core/platform/components/Dialog";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { AppHeader } from "@/components/AppHeader";
import { BackBar, PrimaryButton } from "@/components/BackBar";
import { NearbyPlaces } from "@/components/NearbyPlaces";
import { PhotoPicker, type PickedPhoto } from "@/components/PhotoPicker";
import { PlaceFields } from "@/components/PlaceFields";
import { PlaceSearch } from "@/components/PlaceSearch";
import { SignInPrompt } from "@/components/SignInPrompt";
import { StampResult } from "@/components/StampResult";
import { findSamePlace, suggestPlaces } from "@/lib/places";
import { MAX_PHOTOS, clearPlace, draftForPlace, draftFromWanted, newDraft, withPlace, withWantedPlace, type RecordDraft } from "@/lib/record";
import { useTabi, type RecordIds, type RecordResult } from "@/lib/TabiProvider";
import { RATING_LABELS, WITH_WHOM_LABELS, type Place, type Rating, type WithWhom } from "@/lib/types";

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
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  // 登録済みの場所に自動で切り替えたときの知らせ(#615。読み上げにも伝える)
  const [switchNote, setSwitchNote] = useState("");
  // 保存の前に見つけた、同じ名前・都道府県の登録済みの場所(#616)。足すか、新しい場所にするかを選んでもらう。
  const [sameAsKnown, setSameAsKnown] = useState<Place | null>(null);
  const sameTitleId = useId();
  const nameRef = useRef<HTMLDivElement>(null);
  // 新しい場所・記録の id(保存をやり直しても同じ行になり、二重にならない。#487)。
  const [ids] = useState<RecordIds>(() => ({ placeId: crypto.randomUUID(), visitId: crypto.randomUUID() }));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<RecordResult | null>(null);
  const fixedPlace = !!d.placeId || !!d.wantedId;
  const suggestions = fixedPlace ? [] : suggestPlaces(tabi.places, d.name);
  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  // 入力途中で「← もどる」・下のタブで離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514。写真は残せない)。
  const valuesDirty = edit !== null && JSON.stringify(edit) !== JSON.stringify(initial);
  const guard = useUnsavedChangesGuard(!saving && !result && (valuesDirty || photos.length > 0));
  const draftKey = tabi.ready && tabi.signedIn ? `tabi:record-draft:${placeParam ? `place:${placeParam}` : fromParam ? `from:${fromParam}` : "new"}` : null;
  const formDraft = useFormDraft(draftKey, d, { dirty: valuesDirty, isValid: isRecordDraft, onRestore: setEdit });

  /** 登録済みの場所に「行った日を足す」形にする。入れた行った日・誰と・ひとこと・評価は残す(#615)。 */
  const switchToKnown = (p: Place, note: string) => {
    setEdit(withPlace(d, p));
    setSwitchNote(note);
  };
  /** 「現在地から探す」で、登録済みの場所を選んだ。「行きたい」の場所は「行った」にする記録にする。 */
  const pickKnownNearby = (p: Place) => {
    if (p.wanted) {
      setEdit(withWantedPlace(d, p));
      setSwitchNote(`「${p.name}」は「行きたい」の場所なので、「行った」にします。`);
    } else {
      switchToKnown(p, `「${p.name}」は登録済みの場所なので、行った日を足します。`);
    }
  };
  // 場所の欄で「行きたい」の場所に切り替えたとき(「行きたい」の一覧から来たときは、含めない)
  const pickedWanted = !!d.wantedId && !fromParam;
  /** 「別の場所にする」: 場所の項目だけを空に戻し、名前の欄へ移る(#615)。 */
  const otherPlace = () => {
    setEdit(clearPlace(d));
    setSwitchNote("");
    requestAnimationFrame(() => nameRef.current?.querySelector("input")?.focus());
  };

  const save = async (draft: RecordDraft = d, checkSame = true) => {
    if (saving) return;
    // 手で入れた名前・都道府県が登録済みの場所と同じなら、そちらに足すかを先に確かめる(#616)。
    if (checkSame && !draft.placeId && !draft.wantedId && draft.name.trim()) {
      const known = findSamePlace(tabi.places, { name: draft.name, country: draft.country, pref: draft.pref, gPlaceId: draft.gPlaceId });
      if (known) {
        setSameAsKnown(known);
        return;
      }
    }
    setSaving(true);
    const r = await tabi.record(draft, photos.map((p) => p.file), ids);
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
              {(d.placeId || pickedWanted) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                  <p className="min-w-0 text-[14px]">
                    {pickedWanted ? <>🚩 行きたい場所の「<b>{d.name}</b>」を「行った」にします</> : <>📍 登録済みの「<b>{d.name}</b>」に行った日を足します</>}
                  </p>
                  <button type="button" className="min-h-11 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] px-3 text-sm font-bold" onClick={otherPlace}>
                    別の場所にする
                  </button>
                </div>
              )}
              <p role="status" className="text-[12px] text-[var(--sub)] empty:hidden">{d.placeId || pickedWanted ? switchNote : ""}</p>
              {!fixedPlace && (
                <NearbyPlaces
                  places={tabi.places}
                  onPick={(g) => set({ placeId: null, gPlaceId: g.placeId, name: g.name, country: g.country, pref: g.pref, city: g.city })}
                  onPickKnown={pickKnownNearby}
                />
              )}
              <div ref={nameRef}>
                <PlaceSearch
                  value={d.name}
                  disabled={fixedPlace}
                  onChange={(name) => set({ name, placeId: null, gPlaceId: null })}
                  onPick={(g) => {
                    // 登録済みの同じ場所(同じ Google の場所ID、または同じ名前・都道府県)なら、その場所に行った日を足す(#616)。
                    const known = findSamePlace(tabi.places, { name: g.name, country: g.country, pref: g.pref, gPlaceId: g.placeId });
                    if (known) switchToKnown(known, `「${known.name}」は登録済みの場所なので、行った日を足します。`);
                    else set({ placeId: null, gPlaceId: g.placeId, name: g.name, country: g.country, pref: g.pref, city: g.city });
                  }}
                >
                  {suggestions.length > 0 && (
                    <ul aria-label="登録済みの場所" className="overflow-hidden rounded-xl border border-[var(--line)]">
                      {suggestions.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left last:border-b-0"
                            onClick={() => switchToKnown(p, "")}
                          >
                            <span className="truncate font-bold">{p.name}</span>
                            <span className="flex-none text-[12px] text-[var(--sub)]">登録済み・行った日を足す</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </PlaceSearch>
              </div>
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

            <PhotoPicker photos={photos} onChange={setPhotos} max={MAX_PHOTOS} />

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
        <BackBar onBack={() => guard.confirmLeave(back)} error={tabi.error}>
          <PrimaryButton onClick={() => void save()} disabled={saving}>{saving ? "保存中…" : "保存する"}</PrimaryButton>
        </BackBar>
      )}
      {result && tabi.me && (
        <StampResult
          result={result}
          me={tabi.me}
          onBook={() => router.replace("/book")}
          onClose={() => router.replace("/")}
          onRetryPhotos={async () => {
            const r = await tabi.retryPhotos(result.placeId, result.visitId, result.failed);
            setResult({ ...result, failed: r.failed, unreadable: result.unreadable + r.unreadable });
            return r.failed.length === 0 && r.unreadable === 0;
          }}
        />
      )}
      <Dialog
        open={sameAsKnown !== null}
        onClose={() => setSameAsKnown(null)}
        labelledBy={sameTitleId}
        overlayClassName="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
        className="mx-4 mb-24 w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 sm:mb-0"
      >
        <h2 id={sameTitleId} className="text-base font-bold text-[var(--ink)]">登録済みの「{sameAsKnown?.name}」に足しますか</h2>
        <p className="mt-2 text-sm text-[var(--ink)]">同じ名前・都道府県の場所が、もう登録されています。そこに行った日を足すと、スタンプの回数が増えます。</p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            className="h-12 rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]"
            onClick={() => {
              const known = sameAsKnown;
              setSameAsKnown(null);
              if (!known) return;
              const next = withPlace(d, known);
              setEdit(next);
              void save(next, false);
            }}
          >
            登録済みの場所に足す
          </button>
          <button
            type="button"
            className="h-12 rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold"
            onClick={() => {
              setSameAsKnown(null);
              void save(d, false);
            }}
          >
            新しい場所として記録する
          </button>
          <button type="button" className="min-h-11 text-sm text-[var(--sub)] underline" onClick={() => setSameAsKnown(null)}>
            やめる
          </button>
        </div>
      </Dialog>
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
