"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { describeErrorForUser } from "@note/core/platform/errors";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { DiscardChangesDialog } from "@note/core/platform/components/UnsavedChanges";
import { ActionError } from "@note/core/platform/components/FormError";
import { AppHeader } from "@/components/AppHeader";
import { ChildChoiceButtons } from "@/components/ChildChoiceButtons";
import { FramedImage } from "@/components/FramedImage";
import { CollectedStage, type CollectedVariant } from "@/components/collect/CollectedStage";
import { CornerCropper } from "@/components/collect/CornerCropper";
import {
  DEFAULT_FRAME,
  FRAMES,
  MAX_MEMO_LENGTH,
  MAX_TITLE_LENGTH,
  WORK_KINDS,
  frameLabel,
  normalizeFrame,
  type WorkKind,
} from "@/constants/works";
import { fiscalYear, formatAge, roomName } from "@/lib/age";
import { museumNameOf, type ChildProfile } from "@/lib/db/childProfiles";
import { MAX_WORK_PHOTOS, addWorkPhoto, extraPhotosDroppedMessage, saveWork, validateWork, type WorkInput } from "@/lib/db/works";
import { clearCollectDraft, loadCollectDraft, saveCollectDraft, type CollectDraft } from "@/lib/collectDraft";
import {
  ImageError,
  correctImage,
  loadImageFile,
  prepareExtraPhoto,
  prepareImages,
  rotateClockwise,
  toJpeg,
  type PreparedImages,
  type PreparedPhoto,
} from "@/lib/image/canvas";
import { readPhotoDate } from "@/lib/image/exif";
import { initialQuad, isValidQuad, type Quad } from "@/lib/image/perspective";
import { todayString } from "@/lib/today";
import { TAP_AREA_44 } from "@note/core/platform/tapTarget";

type Step = "pick" | "crop" | "info" | "done";

/** 収蔵と同時に添える補足写真(送る前の控え。プレビュー用の URL つき)。 */
interface ExtraDraft extends PreparedPhoto {
  key: string;
  previewUrl: string;
}

/** 「続けて収蔵する」で、次の作品へ引き継ぐ値(§5.8)。 */
interface Carry {
  childId: string;
  madeOn: string;
  kind: WorkKind;
}

function newWorkId(): string {
  return crypto.randomUUID();
}

const DRAFT_SAVE_DELAY_MS = 500;

function blankForm(carry: Carry | null, fallbackChildId: string, corrected: boolean, photoDate: string | null): WorkInput {
  return {
    id: newWorkId(),
    childId: carry?.childId ?? fallbackChildId,
    // 写真の撮影日が読めれば、それを制作日にする(§5.3)。続けて収蔵するときは前の作品の制作日。
    madeOn: photoDate ?? carry?.madeOn ?? todayString(),
    title: "",
    kind: carry?.kind ?? (corrected ? "drawing" : "craft"),
    memo: "",
    frame: DEFAULT_FRAME,
    isFeatured: false,
  };
}

const pill = (active: boolean) =>
  `flex-none rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
    active ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
  }`;

// 収蔵の流れ(docs/SPEC.md §5.2・§5.6・§5.8): 写真を用意する → 四隅を合わせる → 作品の情報 → 収蔵。
// 「手放しても大丈夫」の案内は、サーバーへの保存が成功してから出す。失敗したら入力を残したまま再試行できる。
// 作品の情報の画面まで進んだら、入力途中の内容(補正した写真を含む)を端末に残し、次に開いたときに続きから収蔵できる(§7)。
export function CollectFlow({ profiles, userId }: { profiles: ChildProfile[]; userId: string }) {
  const today = todayString();
  const [rawStep, setStep] = useState<Step>("pick");
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  // 四隅合わせは、元の写真が無いと何も出せない(続きから再開した作品など)。そのときは写真選びにする(#581)。
  const step: Step = rawStep === "crop" && (!source || !quad) ? "pick" : rawStep;
  const [corrected, setCorrected] = useState<HTMLCanvasElement | null>(null);
  const [wasCorrected, setWasCorrected] = useState(true);
  const [form, setForm] = useState<WorkInput | null>(null);
  const [carry, setCarry] = useState<Carry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<WorkInput | null>(null);
  // 収蔵の記念の演出は、この画面での1回目だけ長く(full)、続けて収蔵する2回目以降は短く(short)する。
  const [variant, setVariant] = useState<CollectedVariant>("full");
  const completedRef = useRef(0);
  const [photoDate, setPhotoDate] = useState<string | null>(null);
  const [draft, setDraft] = useState<CollectDraft | null>(null);
  // 入力途中の作品の「破棄する」は、確かめてから消す(#514)。
  const [confirmDiscardDraft, setConfirmDiscardDraft] = useState(false);
  const draftImageRef = useRef<{ canvas: HTMLCanvasElement; blob: Blob } | null>(null);
  const draftSourceRef = useRef<{ canvas: HTMLCanvasElement; blob: Blob } | null>(null);
  // 「写真から選ぶ」でまとめて選んだ写真のうち、まだ収蔵していないもの。先頭がいま直している写真(§5.8)。
  const [queue, setQueue] = useState<File[]>([]);
  const [batchTotal, setBatchTotal] = useState(0);
  const preparedRef = useRef<{ canvas: HTMLCanvasElement; images: PreparedImages } | null>(null);
  const [extras, setExtras] = useState<ExtraDraft[]>([]);
  const [extrasFailed, setExtrasFailed] = useState(0);
  const extraRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  const bottomNotices = step === "crop" || step === "info";
  const previewUrl = useMemo(() => corrected?.toDataURL("image/jpeg", 0.85) ?? null, [corrected]);

  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [step]);

  // 前回の入力途中の作品があれば、続きから収蔵できるようにする。
  useEffect(() => {
    let cancelled = false;
    loadCollectDraft(userId).then(
      (found) => {
        if (!cancelled) setDraft(found);
      },
      (e: unknown) => console.error(e),
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // 作品の情報の画面では、入力のたびに(少し待ってから)端末へ残す。
  useEffect(() => {
    if (step !== "info" || !form || !corrected) return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (draftImageRef.current?.canvas !== corrected) {
            draftImageRef.current = { canvas: corrected, blob: await toJpeg(corrected) };
          }
          // 続きから再開したあとも補正し直せるよう、補正前の写真と四隅の点も残す(この端末の中だけ)。
          if (source && draftSourceRef.current?.canvas !== source) {
            draftSourceRef.current = { canvas: source, blob: await toJpeg(source) };
          }
          const original = source && quad && draftSourceRef.current ? { image: draftSourceRef.current.blob, quad } : undefined;
          await saveCollectDraft({ userId, form, image: draftImageRef.current.blob, original, wasCorrected, savedAt: new Date().toISOString() });
        } catch (e) {
          // 残せなくても収蔵はできる(端末の保存領域が使えないブラウザなど)。
          console.error(e);
        }
      })();
    }, DRAFT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [step, form, corrected, wasCorrected, source, quad, userId]);

  async function resumeDraft() {
    if (!draft) return;
    setError(null);
    setBusy("前回の続きを読み込んでいます…");
    try {
      const canvas = await loadImageFile(draft.image);
      // 補正前の写真も残っていれば、四隅合わせへ戻れるようにする。読めなくても、補正後の写真で続けられる。
      const original = draft.original;
      const originalCanvas = original ? await loadImageFile(original.image).catch(() => null) : null;
      setSource(originalCanvas);
      setQuad(original && originalCanvas ? original.quad : null);
      draftSourceRef.current = original && originalCanvas ? { canvas: originalCanvas, blob: original.image } : null;
      setCorrected(canvas);
      draftImageRef.current = { canvas, blob: draft.image };
      preparedRef.current = null;
      setWasCorrected(draft.wasCorrected);
      // 更新前に残した入力途中には、昔の額縁の値(木・自動など)があることがある。
      setForm({ ...draft.form, frame: normalizeFrame(draft.form.frame) });
      setDraft(null);
      setStep("info");
    } catch (e) {
      console.error(e);
      setError("前回の続きを読み込めませんでした。お手数ですが、写真からやり直してください。");
      void discardDraft();
    } finally {
      setBusy(null);
    }
  }

  async function discardDraft() {
    setDraft(null);
    try {
      await clearCollectDraft();
    } catch (e) {
      console.error(e);
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setBatchTotal(files.length);
    await openFirst(files);
  }

  /** 先頭の写真を四隅合わせに出す。読み込めない写真はとばして、次の写真を試す。 */
  async function openFirst(files: File[]) {
    setError(null);
    setBusy("写真を読み込んでいます…");
    let problem = "";
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        try {
          const [canvas, taken] = await Promise.all([loadImageFile(file), readPhotoDate(file)]);
          setPhotoDate(taken && taken <= today ? taken : null);
          setSource(canvas);
          setQuad(initialQuad(canvas.width, canvas.height));
          setQueue(files.slice(i));
          if (i > 0) setError(`読み込めない写真が${i}枚あったので、とばしました。`);
          setStep("crop");
          return;
        } catch (e) {
          problem =
            e instanceof ImageError && e.reason === "too-large"
              ? "写真が大きすぎて読み込めません(40MB まで)。別の写真を選んでください。"
              : "この写真は読み込めませんでした。別の写真を選んでください。";
        }
      }
      // 選び直した写真がどれも読めないときも、前に選んだ写真は使わない(どの写真を直しているか分からなくなるため)。
      setQueue([]);
      setSource(null);
      setQuad(null);
      setError(files.length > 1 ? "選んだ写真は、どれも読み込めませんでした。別の写真を選んでください。" : problem);
    } finally {
      setBusy(null);
    }
  }

  function rotate() {
    if (!source) return;
    const rotated = rotateClockwise(source);
    setSource(rotated);
    setQuad(initialQuad(rotated.width, rotated.height));
  }

  function finishCrop(useCorrection: boolean) {
    if (!source || !quad) return;
    if (useCorrection && !isValidQuad(quad)) {
      setError("4つの点が交差しています。左上・右上・右下・左下の順に、作品の角へ合わせてください。");
      return;
    }
    setError(null);
    setBusy("写真を直しています…");
    // 描画を先に済ませてから重い計算をする(「直しています」を表示するため)。
    setTimeout(() => {
      try {
        const result = correctImage(source, useCorrection ? quad : null);
        setCorrected(result);
        setWasCorrected(useCorrection);
        preparedRef.current = null;
        setForm((prev) => prev ?? blankForm(carry, profiles[0]?.id ?? "", useCorrection, photoDate));
        setStep("info");
      } catch (e) {
        console.error(e);
        setError("写真を直せませんでした。点の位置を変えて、もう一度お試しください。");
      } finally {
        setBusy(null);
      }
    }, 30);
  }

  async function save() {
    if (!form || !corrected) return;
    const problem = validateWork(form, today);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy("保存しています…");
    try {
      if (preparedRef.current?.canvas !== corrected) {
        preparedRef.current = { canvas: corrected, images: await prepareImages(corrected) };
      }
      await saveWork(form, preparedRef.current.images, today);
      // 補足写真は、作品を収蔵できてから足す。足せなかった分があっても、作品は収蔵できている(詳細の画面から足せる)。
      let failed = 0;
      for (const extra of extras) {
        try {
          await addWorkPhoto(form.id, extra);
        } catch (e) {
          failed += 1;
          console.error(e);
          reportHandledError("sakuhin/save-extra-photo", e);
        }
      }
      setExtrasFailed(failed);
      void clearCollectDraft().catch((e: unknown) => console.error(e));
      setSaved(form);
      completedRef.current += 1;
      setVariant(completedRef.current === 1 ? "full" : "short");
      setCarry({ childId: form.childId, madeOn: form.madeOn, kind: form.kind });
      setQueue((prev) => prev.slice(1));
      setStep("done");
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/save-work", e);
      setError(`${describeErrorForUser(e, "収蔵できませんでした")}。入力はそのまま残っています。もう一度「収蔵する」を押してください。`);
    } finally {
      setBusy(null);
    }
  }

  async function onExtraFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const picked = files.slice(0, MAX_WORK_PHOTOS - extras.length);
    if (picked.length === 0) return;
    setBusy("補足写真を読み込んでいます…");
    const problems: string[] = [];
    if (files.length > picked.length) problems.push(extraPhotosDroppedMessage(files.length - picked.length));
    for (const file of picked) {
      try {
        const prepared = await prepareExtraPhoto(file);
        setExtras((prev) => [...prev, { ...prepared, key: crypto.randomUUID(), previewUrl: URL.createObjectURL(prepared.blob) }].slice(0, MAX_WORK_PHOTOS));
      } catch (e) {
        problems.push(
          e instanceof ImageError && e.reason === "too-large"
            ? "写真が大きすぎて読み込めません(40MB まで)。別の写真を選んでください。"
            : "この写真は読み込めませんでした。別の写真を選んでください。",
        );
      }
    }
    setError(problems.length > 0 ? [...new Set(problems)].join("\n") : null);
    setBusy(null);
  }

  function removeExtra(key: string) {
    setExtras((prev) => {
      const target = prev.find((x) => x.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.key !== key);
    });
  }

  function clearExtras() {
    extras.forEach((x) => URL.revokeObjectURL(x.previewUrl));
    setExtras([]);
    setExtrasFailed(0);
  }

  function startNext(keepValues: boolean) {
    clearExtras();
    setSource(null);
    setQuad(null);
    setCorrected(null);
    setForm(null);
    setSaved(null);
    setError(null);
    preparedRef.current = null;
    draftImageRef.current = null;
    draftSourceRef.current = null;
    setPhotoDate(null);
    if (!keepValues) setCarry(null);
    setStep("pick");
  }

  /** まとめて選んだ写真の、次の1枚へ進む。 */
  function openNext(rest: File[]) {
    startNext(true);
    void openFirst(rest);
  }

  const child = profiles.find((p) => p.id === form?.childId) ?? profiles[0];
  const stepNumber = step === "pick" ? 1 : step === "crop" ? 2 : 3;
  // 元の写真(補正の前)が残っていない下書き(以前の版で残したもの)から再開したときは、四隅合わせへは戻れない。写真選びへ戻る(#581)。
  const canRecrop = !!source && !!quad;
  const back = step === "crop" ? () => setStep("pick") : step === "info" ? () => setStep(canRecrop ? "crop" : "pick") : null;
  const backLabel = step === "info" && !canRecrop ? "← 写真を選び直す" : "← もどる";
  const title =
    step === "pick" ? (carry ? "続けて収蔵する" : "作品を収蔵する") : step === "crop" ? "四隅を合わせる" : step === "info" ? "作品の情報" : "収蔵しました";

  return (
    <>
      <AppHeader>
        <div className="flex items-center gap-2.5">
          {back && (
            <button
              type="button"
              onClick={back}
              className="flex-none inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--sub)]"
            >
              {backLabel}
            </button>
          )}
          <p className="text-[15px] font-bold">{title}</p>
        </div>
      </AppHeader>

      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-6">
        {step !== "done" && (
          <div className="flex gap-1.5" aria-label={`ステップ ${stepNumber} / 3`}>
            {[1, 2, 3].map((n) => (
              <i key={n} className={`h-1.5 flex-1 rounded-full ${n <= stepNumber ? "bg-[var(--accent)]" : "bg-[var(--line)]"}`} />
            ))}
          </div>
        )}

        {(step === "crop" || step === "info") && batchTotal > 1 && queue.length > 0 && (
          <p className="text-xs font-bold tabular-nums text-[var(--sub)]">
            選んだ写真 {batchTotal - queue.length + 1} / {batchTotal}枚目
          </p>
        )}

        {/* 四隅・情報の画面では、失敗と「保存しています…」を下に固定したボタンのすぐ上に出す(下まで入力して押しても見える。#515)。 */}
        {!bottomNotices && error && (
          <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
        {!bottomNotices && busy && (
          <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--sub)]">
            {busy}
          </p>
        )}

        {step === "pick" && (
          <>
            {queue.length > 1 && source && quad && !busy && (
              <button type="button" onClick={() => setStep("crop")} className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-sm font-bold">
                選んだ写真の続きへ(残り{queue.length}枚)
              </button>
            )}
            {draft && queue.length === 0 && (
              <section className="flex flex-col gap-2.5 rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3.5">
                <p className="text-sm font-bold">入力途中の作品があります</p>
                <p className="text-xs text-[var(--sub)]">
                  {draft.form.title.trim() || "無題"} ・ {draft.form.madeOn.replace(/-/g, "/")} の作品。続きから収蔵できます。
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void resumeDraft()}
                    disabled={!!busy}
                    className="flex-1 rounded-full bg-[var(--accent-strong)] py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
                  >
                    続きから収蔵する
                  </button>
                  <button type="button" onClick={() => setConfirmDiscardDraft(true)} className="flex-none rounded-full px-4 py-2.5 text-sm text-[var(--sub)]">
                    破棄する
                  </button>
                </div>
              </section>
            )}
            <p className="text-sm text-[var(--sub)]">
              {/* 初めての人にも「収蔵」が何をすることか分かるよう、言葉の意味を添える(SPEC §3。#582)。続けて収蔵するときは要らない。 */}
              {carry ? "作者・制作日・種類は、前の作品と同じにします。" : "「収蔵」は、作品の写真を額に入れて、美術館に飾って残すことです。持ち帰った作品を写真に撮りましょう。"}
            </p>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} data-testid="camera-input" />
            <input ref={libraryRef} type="file" accept="image/*" multiple hidden onChange={onFile} data-testid="library-input" />
            <button
              type="button"
              disabled={!!busy}
              onClick={() => cameraRef.current?.click()}
              className="flex items-center gap-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left disabled:opacity-60"
            >
              <span aria-hidden="true" className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-[var(--accent-soft)] text-2xl">
                📷
              </span>
              <span>
                <b className="block text-[15px]">撮影する</b>
                <small className="text-xs text-[var(--sub)]">真上から撮るときれいです</small>
              </span>
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => libraryRef.current?.click()}
              className="flex items-center gap-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left disabled:opacity-60"
            >
              <span aria-hidden="true" className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-[var(--accent-soft)] text-2xl">
                🖼️
              </span>
              <span>
                <b className="block text-[15px]">写真から選ぶ</b>
                <small className="text-xs text-[var(--sub)]">撮っておいた写真を使います。まとめて選べます</small>
              </span>
            </button>
          </>
        )}

        {step === "crop" && source && quad && (
          <>
            <p className="text-sm leading-snug text-[var(--sub)]">4つの点を、作品の角に合わせてください。ななめに撮った写真も、まっすぐに直ります。</p>
            <CornerCropper source={source} quad={quad} onChange={setQuad} />
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={rotate} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] text-[var(--sub)]">
                ↻ 90°回す
              </button>
              <button
                type="button"
                onClick={() => setQuad(initialQuad(source.width, source.height))}
                className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] text-[var(--sub)]"
              >
                点を元に戻す
              </button>
              <button
                type="button"
                onClick={() => finishCrop(false)}
                disabled={!!busy}
                className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] text-[var(--sub)]"
              >
                補正しない(立体の作品)
              </button>
              {/* 入力を始めた作品(form がある)は、とばすと入力の行き先が分からなくなるので出さない。 */}
              {queue.length > 1 && !form && (
                <button
                  type="button"
                  onClick={() => openNext(queue.slice(1))}
                  disabled={!!busy}
                  className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] text-[var(--sub)] disabled:opacity-60"
                >
                  この写真はとばす
                </button>
              )}
            </div>
            {/* 小さい画面でも、スクロールせずに押せるよう、下のタブの上に固定する。 */}
            <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-10">
              <ActionError message={error} className="mb-2 shadow-lg" />
              {busy && (
                <p role="status" className="mb-2 rounded-xl bg-[var(--surface-2)] px-4 py-2.5 text-sm text-[var(--sub)] shadow-lg">
                  {busy}
                </p>
              )}
              <button
                type="button"
                onClick={() => finishCrop(true)}
                disabled={!!busy}
                className="w-full rounded-full bg-[var(--accent-strong)] py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-lg disabled:opacity-60"
              >
                この形で直す
              </button>
            </div>
          </>
        )}

        {step === "info" && form && corrected && previewUrl && (
          <>
            <div className="grid place-items-center rounded-[20px] bg-[var(--surface-2)] px-6 py-6">
              <FramedImage
                src={previewUrl}
                alt="収蔵する作品"
                width={corrected.width}
                height={corrected.height}
                frame={form.frame}
                favorite={{ on: form.isFeatured, onToggle: () => setForm({ ...form, isFeatured: !form.isFeatured }) }}
                large
                style={{ width: `min(100%, ${corrected.width >= corrected.height ? 300 : 210}px)` }}
              />
            </div>

            {profiles.length > 1 && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-[13px] font-bold">作者</legend>
                <ChildChoiceButtons profiles={profiles} selectedId={form.childId} onSelect={(id) => setForm({ ...form, childId: id })} />
              </fieldset>
            )}

            <label className="flex flex-col gap-1.5 text-[13px] font-bold">
              制作日
              <input
                type="date"
                value={form.madeOn}
                max={today}
                onChange={(e) => setForm({ ...form, madeOn: e.target.value })}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal"
              />
              {child?.birth_date && form.madeOn && (
                <span className="text-xs text-[var(--accent-text)]">
                  {formatAge(child.birth_date, form.madeOn)}のとき ・ {museumNameOf(child)}の{roomName(child.birth_date, fiscalYear(form.madeOn))}に飾ります
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] font-bold">
              <span>
                タイトル<span className="ml-1.5 text-xs font-medium text-[var(--sub)]">任意</span>
              </span>
              <input
                value={form.title}
                maxLength={MAX_TITLE_LENGTH}
                placeholder="例: ママとうさぎ"
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal placeholder:text-[var(--sub)]"
              />
            </label>

            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-bold">種類</legend>
              <div className="flex flex-wrap gap-1.5">
                {WORK_KINDS.map((k) => (
                  <button key={k.value} type="button" aria-pressed={k.value === form.kind} onClick={() => setForm({ ...form, kind: k.value })} className={pill(k.value === form.kind)}>
                    {k.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1.5 text-[13px] font-bold">
              <span>
                ひとことメモ<span className="ml-1.5 text-xs font-medium text-[var(--sub)]">任意</span>
              </span>
              <textarea
                value={form.memo}
                maxLength={MAX_MEMO_LENGTH}
                placeholder="例: うさぎがママをおむかえにきたところ"
                onChange={(e) => setForm({ ...form, memo: e.target.value })}
                className="min-h-[70px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal placeholder:text-[var(--sub)]"
              />
            </label>

            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-bold">額縁</legend>
              <div className="flex flex-wrap gap-1.5">
                {FRAMES.map(({ value }) => (
                  <button key={value} type="button" aria-pressed={value === form.frame} onClick={() => setForm({ ...form, frame: value })} className={pill(value === form.frame)}>
                    {frameLabel(value)}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-bold">
                補足写真<span className="ml-1.5 text-xs font-medium text-[var(--sub)]">任意・{extras.length} / {MAX_WORK_PHOTOS}</span>
              </legend>
              <p className="text-xs leading-relaxed text-[var(--sub)]">作品を持った子どもの写真など、いっしょに残したい写真です。額縁には入れず、作品の詳細で見られます。</p>
              <input ref={extraRef} type="file" accept="image/*" multiple hidden aria-label="補足写真を選ぶ" onChange={(e) => void onExtraFile(e)} data-testid="extra-input" />
              <div className="flex flex-wrap items-center gap-3">
                {extras.map((x, i) => (
                  // 角の ✕ の当たり判定(44px)が写真の外へはみ出せるよう、角丸は写真に付けて、枠の overflow-hidden は付けない(#527)。
                  <span key={x.key} className="relative h-16 w-16 rounded-xl bg-[var(--surface-2)]">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 端末内の一時 URL のプレビュー */}
                    <img src={x.previewUrl} alt={`補足写真 ${i + 1}`} className="h-full w-full rounded-xl object-cover" />
                    <button
                      type="button"
                      onClick={() => removeExtra(x.key)}
                      aria-label={`補足写真 ${i + 1} を外す`}
                      className={`absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/55 text-[12px] text-white ${TAP_AREA_44}`}
                    >
                      ✕
                    </button>
                  </span>
                ))}
                {extras.length < MAX_WORK_PHOTOS && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => extraRef.current?.click()}
                    className="h-16 rounded-xl border border-dashed border-[var(--line)] px-3 text-xs font-bold text-[var(--sub)] disabled:opacity-60"
                  >
                    ＋ 写真を足す
                  </button>
                )}
              </div>
            </fieldset>

            <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-10">
              <ActionError message={error} className="mb-2 shadow-lg" />
              {busy && (
                <p role="status" className="mb-2 rounded-xl bg-[var(--surface-2)] px-4 py-2.5 text-sm text-[var(--sub)] shadow-lg">
                  {busy}
                </p>
              )}
              <button
                type="button"
                onClick={() => void save()}
                disabled={!!busy}
                className="w-full rounded-full bg-[var(--accent-strong)] py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-lg disabled:opacity-60"
              >
                {busy ? "保存しています…" : "収蔵する"}
              </button>
            </div>
            {!wasCorrected && <p className="text-xs text-[var(--sub)]">補正していない写真を、そのまま額に入れて収蔵します。</p>}
          </>
        )}

        {step === "done" && saved && corrected && previewUrl && (
          <>
            <section className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-6 text-center">
              <h2 className="text-xl font-bold">収蔵しました</h2>
              {/* 記念のアニメーション: 作品が額縁に入り、美術館の壁に掛かって、札と「収蔵」の判子が付く(CollectedStage。動きを減らす設定では動かさない)。 */}
              <CollectedStage
                src={previewUrl}
                title={saved.title}
                madeOn={saved.madeOn}
                width={corrected.width}
                height={corrected.height}
                frame={saved.frame}
                variant={variant}
              />
              <p className="text-sm leading-relaxed">
                {child ? museumNameOf(child) : "美術館"}に飾りました。
                <br />
                ずっとここで、いつでも見返せます。
              </p>
            </section>
            {extrasFailed > 0 && (
              <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--sub)]">
                補足写真は{extrasFailed}枚、足せませんでした。作品の詳細から足し直せます。
              </p>
            )}
            {queue.length > 0 ? (
              <button type="button" onClick={() => openNext(queue)} className="rounded-full bg-[var(--accent-strong)] py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-lg">
                次の写真へ(残り{queue.length}枚)
              </button>
            ) : (
              <button type="button" onClick={() => startNext(true)} className="rounded-full bg-[var(--accent-strong)] py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-lg">
                📷 続けて収蔵する
              </button>
            )}
            <Link href="/" className="rounded-full border border-[var(--line)] bg-[var(--surface)] py-3 text-center text-sm font-bold">
              美術館へ
            </Link>
          </>
        )}
      </main>
      <DiscardChangesDialog
        open={confirmDiscardDraft}
        message={draft ? `「${draft.form.title.trim() || "無題"}」(${draft.form.madeOn.replace(/-/g, "/")})の入力途中の作品を消します。` : undefined}
        onDiscard={() => {
          setConfirmDiscardDraft(false);
          void discardDraft();
        }}
        onCancel={() => setConfirmDiscardDraft(false)}
      />
    </>
  );
}
