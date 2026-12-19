"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { DiscardChangesDialog } from "@note/core/platform/components/UnsavedChanges";
import { AutoGrowTextarea } from "@note/core/platform/components/AutoGrowTextarea";
import { describeErrorForUser } from "@note/core/platform/errors";
import { BackBar } from "@/components/BackBar";
import { FulfillCelebration } from "@/components/FulfillCelebration";
import { PhotoField } from "@/components/PhotoField";
import { fulfillDream, validateFulfillInput, type FulfillInput } from "@/lib/db/dreams";
import { MAX_PHOTOS, splitPhotos } from "@/lib/db/media";
import { clearFulfillDraft, loadFulfillDraft, saveFulfillDraft } from "@/lib/dreamDraft";
import { MAX_FULFILLED_NOTE_LENGTH, type Dream } from "@/lib/dreams";
import { detailHref, hasMediaChanges, saveDreamMedia, type MediaResult } from "@/lib/saveDreamMedia";
import type { LoadedMedia } from "@/lib/useDreamMedia";
import { usePhotoDraft } from "@/lib/usePhotoDraft";

const INPUT = "w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base";
const LABEL = "text-[13px] font-bold text-[var(--sub)]";

/**
 * 叶った画面(docs/SPEC.md §7.1。mock.html の「叶った」)。叶った日・ひとこと感想・感想の写真を入れて保存する。
 * まだ叶っていないゆめなら「叶ったことにする」で保存し、演出のあと一覧へ戻る(§6.3)。
 * 叶ったゆめなら「感想を直す」画面になり、保存すると詳細へ戻る(演出は出さない。§11 Y40)。
 * 入力途中の叶った日と感想は、この端末に残す(写真は残さない。§11 Y42)。
 */
export function FulfillForm({
  dream,
  media,
  me,
  today,
  fulfilledCount,
  backHref,
}: {
  dream: Dream;
  /** そのゆめの写真(ゆめの写真と、感想の写真)。 */
  media: LoadedMedia;
  me: string;
  /** 日本時間の今日("YYYY-MM-DD")。 */
  today: string;
  /** 見られるゆめのうち、もう叶っているものの数(演出の「○こ目」に使う)。 */
  fulfilledCount: number;
  /** 下の固定バーの「← もどる」の戻り先(履歴が無いとき。ふつうは詳細。#584) */
  backHref?: string;
}) {
  const router = useRouter();
  const editing = dream.fulfilledOn !== null;
  const initial: FulfillInput = { on: dream.fulfilledOn ?? today, note: dream.fulfilledNote ?? "" };
  const [restored] = useState(() => loadFulfillDraft(me, dream.id));
  const [form, setForm] = useState<FulfillInput>(() => (restored ? { on: restored.on, note: restored.note } : initial));
  // 「最初からにする」は、ほかの画面と同じ確認を出してから消す(#514)。
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const [showRestored, setShowRestored] = useState(!!restored);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState<{ next: string; failed: boolean } | null>(null);

  // 感想の写真は、ゆめの写真と合わせて5枚まで(§7.1。§11 Y44)。
  const [{ dream: dreamPhotos, fulfilled: fulfilledPhotos }] = useState(() => splitPhotos(media.photos));
  const photoMax = Math.max(0, MAX_PHOTOS - dreamPhotos.length);
  const photos = usePhotoDraft(fulfilledPhotos, media.urls, photoMax, `写真は、ゆめの写真と合わせて${MAX_PHOTOS}枚までです。`);

  useEffect(() => {
    if (!dirty || saving || celebrating) return;
    saveFulfillDraft(me, dream.id, { ...form, savedAt: new Date().toISOString() });
  }, [dirty, saving, celebrating, form, me, dream.id]);

  const goNext = useCallback(() => {
    if (celebrating) router.replace(celebrating.next);
  }, [celebrating, router]);

  function update(patch: Partial<FulfillInput>) {
    setForm((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setError(null);
  }

  function startOver() {
    clearFulfillDraft(me, dream.id);
    setForm(initial);
    photos.reset();
    setDirty(false);
    setShowRestored(false);
    setError(null);
  }

  async function addPhotos(files: File[]) {
    setError(null);
    const problem = await photos.add(files);
    if (problem) setError(problem);
  }

  async function save() {
    const problem = validateFulfillInput(form, today);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await fulfillDream(dream.id, form, today);
    } catch (e) {
      console.error(e);
      reportHandledError("save/yume-fulfill", e);
      setError(describeErrorForUser(e, "保存できませんでした。もう一度お試しください。"));
      setSaving(false);
      return;
    }
    // 叶ったことは保存できた。感想の写真の変化を反映し、一部が失敗しても先へ進んで知らせる(§11 Y37 と同じ)。
    const changes = { removePhotos: photos.removed, addPhotos: photos.addedImages, photosForFulfilled: true, removeLinkIds: [], addLinks: [] };
    let result: MediaResult | null = null;
    if (hasMediaChanges(changes)) result = await saveDreamMedia(me, dream.id, changes);
    clearFulfillDraft(me, dream.id);
    const failed = result !== null && result.photoFailed > 0;
    const next = editing || failed ? detailHref(dream.id, result, "fulfill") : "/";
    if (editing) {
      router.replace(next);
      return;
    }
    setCelebrating({ next, failed });
  }

  if (celebrating) {
    return (
      <FulfillCelebration
        dream={dream}
        nth={fulfilledCount + 1}
        nextLabel={celebrating.failed ? "くわしい画面へ" : "一覧へ"}
        onDone={goNext}
      />
    );
  }

  const busy = saving || photos.preparing;

  return (
    <>
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
      {!editing && (
        <p className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm leading-relaxed">
          叶ったゆめは、一覧の下の「叶ったこと」に残ります。あとから思い出として見返せます。
        </p>
      )}
      {showRestored ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber-text)]">
          <span>前に入力していた途中の内容を出しています(写真は残っていません)</span>
          <button type="button" onClick={() => setConfirmStartOver(true)} className="flex-none underline">
            最初からにする
          </button>
          <DiscardChangesDialog
            open={confirmStartOver}
            message="前に入力していた途中の内容を消して、最初から書きます。"
            onDiscard={() => {
              setConfirmStartOver(false);
              startOver();
            }}
            onCancel={() => setConfirmStartOver(false)}
          />
        </div>
      ) : (
        <p className="rounded-xl bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber-text)]">入力の途中は、この端末に残ります</p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="fulfilled-on" className={LABEL}>
          叶った日
        </label>
        <input id="fulfilled-on" type="date" max={today} value={form.on} onChange={(e) => update({ on: e.target.value })} className={INPUT} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="fulfilled-note" className={LABEL}>
          ひとこと感想
          <small className="ml-1.5 text-[12px] font-medium">任意・{MAX_FULFILLED_NOTE_LENGTH}文字まで</small>
        </label>
        <AutoGrowTextarea
          id="fulfilled-note"
          rows={3}
          maxLength={MAX_FULFILLED_NOTE_LENGTH}
          value={form.note}
          onChange={(e) => update({ note: e.target.value })}
          placeholder="どうだった?"
          className={`${INPUT} leading-relaxed`}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={LABEL}>
          写真
          <small className="ml-1.5 text-[12px] font-medium">
            任意。ゆめの写真と合わせて{MAX_PHOTOS}枚まで({photos.count}/{photoMax})
          </small>
        </span>
        {photoMax === 0 ? (
          <p className="text-xs leading-relaxed text-[var(--sub)]">
            ゆめの写真がもう{MAX_PHOTOS}枚あるため、足せません。足すときは「直す」で、ゆめの写真を外してください。
          </p>
        ) : (
          <>
            <PhotoField
              photos={photos.thumbs}
              max={photoMax}
              preparing={photos.preparing}
              disabled={saving}
              onAdd={(files) => void addPhotos(files)}
              onRemove={photos.remove}
            />
            <p className="text-xs text-[var(--sub)]">写真は、入力の途中の内容としては残りません。</p>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}

      {!editing && <p className="text-center text-[13px] text-[var(--sub)]">まちがえたら、あとで「まだ叶っていない」に戻せます</p>}
    </main>
      {/* 保存は、足す・直す画面と同じく下に固定したバーの右に置く(親指で押しやすい。#584)。 */}
      <BackBar backHref={backHref ?? `/item?id=${dream.id}`}>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || !form.on}
          className="h-[52px] rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)] disabled:opacity-50"
        >
          {saving ? "保存しています…" : editing ? "保存" : "叶ったことにする"}
        </button>
      </BackBar>
    </>
  );
}
