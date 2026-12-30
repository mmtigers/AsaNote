"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ActionError } from "@note/core/platform/components/FormError";
import { useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { describeErrorForUser } from "@note/core/platform/errors";
import { FramedImage } from "@/components/FramedImage";
import { CornerCropper } from "@/components/collect/CornerCropper";
import { getPhotoUrls, replaceWorkPhoto, type Work } from "@/lib/db/works";
import { ImageError, correctImage, loadImageFile, prepareImages, rotateClockwise } from "@/lib/image/canvas";
import { fullQuad, initialQuad, isValidQuad, type Quad } from "@/lib/image/perspective";

const subButton = "rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] text-[var(--sub)] disabled:opacity-60";
const mainButton = "w-full rounded-full bg-[var(--accent-strong)] py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-lg disabled:opacity-60";

// 収蔵した作品の写真の補正のやり直し(docs/SPEC.md §5.5)。今の写真を開いて四隅を合わせ直すか、別の写真に替える。
// 残っているのは補正後の写真だけ(§11 D9)なので、切れた部分を戻したいときは、元の写真を選び直してもらう。
// 保存すると前の写真は戻せないため、額に入れた仕上がりを見てから保存する。
export function PhotoEditor({ work, onSaved, onClose }: { work: Work; onSaved: () => Promise<void>; onClose: () => void }) {
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  /** 別の写真に替えたか(替えていなければ、今の写真の補正し直し)。 */
  const [replaced, setReplaced] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState<string | null>("今の写真を読み込んでいます…");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const guard = useUnsavedChangesGuard(touched);
  const resultUrl = useMemo(() => result?.toDataURL("image/jpeg", 0.85) ?? null, [result]);

  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const url = (await getPhotoUrls([work.imagePath])).get(work.imagePath);
        if (!url) throw new Error("photo url not found");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`photo ${response.status}`);
        const canvas = await loadImageFile(await response.blob());
        if (cancelled) return;
        setSource(canvas);
        setQuad(fullQuad(canvas.width, canvas.height));
      } catch (e) {
        console.error(e);
        reportHandledError("sakuhin/load-photo-to-edit", e);
        if (!cancelled) setError("今の写真を読み込めませんでした。電波の良いところで開き直すか、別の写真を選んでください。");
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [work.imagePath]);

  const startQuad = (canvas: HTMLCanvasElement, isNew: boolean) => (isNew ? initialQuad : fullQuad)(canvas.width, canvas.height);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setBusy("写真を読み込んでいます…");
    try {
      const canvas = await loadImageFile(file);
      setSource(canvas);
      setQuad(startQuad(canvas, true));
      setReplaced(true);
      setTouched(true);
    } catch (e) {
      setError(
        e instanceof ImageError && e.reason === "too-large"
          ? "写真が大きすぎて読み込めません(40MB まで)。別の写真を選んでください。"
          : "この写真は読み込めませんでした。別の写真を選んでください。",
      );
    } finally {
      setBusy(null);
    }
  }

  function rotate() {
    if (!source) return;
    const rotated = rotateClockwise(source);
    setSource(rotated);
    setQuad(startQuad(rotated, replaced));
    setTouched(true);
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
        setResult(correctImage(source, useCorrection ? quad : null));
      } catch (e) {
        console.error(e);
        setError("写真を直せませんでした。点の位置を変えて、もう一度お試しください。");
      } finally {
        setBusy(null);
      }
    }, 30);
  }

  async function save() {
    if (!result) return;
    setError(null);
    setBusy("保存しています…");
    try {
      await replaceWorkPhoto(work.id, await prepareImages(result));
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/replace-work-photo", e);
      setError(describeErrorForUser(e, "写真を保存できませんでした"));
      setBusy(null);
      return;
    }
    await onSaved();
    onClose();
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold">写真を直す</h2>
        <button type="button" disabled={busy === "保存しています…"} onClick={() => guard.confirmLeave(onClose)} className="min-h-11 rounded-full px-3 text-sm text-[var(--sub)] disabled:opacity-60">
          やめる
        </button>
      </div>
      <input ref={inputRef} type="file" accept="image/*" hidden aria-label="別の写真を選ぶ" onChange={(e) => void onFile(e)} />

      {result && resultUrl ? (
        <div className="grid place-items-center rounded-[20px] bg-[var(--surface-2)] px-5 py-6">
          <FramedImage
            src={resultUrl}
            alt="直したあとの写真"
            width={result.width}
            height={result.height}
            frame={work.frame}
            large
            style={{ width: `min(100%, ${result.width >= result.height ? 400 : 290}px)` }}
          />
        </div>
      ) : (
        <>
          <p className="text-sm leading-snug text-[var(--sub)]">
            {replaced
              ? "4つの点を、作品の角に合わせてください。"
              : "点を動かして四隅を合わせ直せます。前に切れた部分を戻すには、「別の写真を選ぶ」で元の写真を選んでください。"}
          </p>
          {source && quad && (
            // 初めの点は写真の角にあるので、点の当たり判定が画面の外へはみ出さないように、左右に余白を取る。
            <div className="px-3">
              <CornerCropper
                source={source}
                quad={quad}
                reserved="33rem"
                onChange={(next) => {
                  setQuad(next);
                  setTouched(true);
                }}
              />
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            {source && quad && (
              <>
                <button type="button" disabled={!!busy} onClick={rotate} className={subButton}>
                  ↻ 90°回す
                </button>
                <button type="button" disabled={!!busy} onClick={() => setQuad(startQuad(source, replaced))} className={subButton}>
                  点を元に戻す
                </button>
                {replaced && (
                  <button type="button" disabled={!!busy} onClick={() => finishCrop(false)} className={subButton}>
                    補正しない(立体の作品)
                  </button>
                )}
              </>
            )}
            <button type="button" disabled={!!busy} onClick={() => inputRef.current?.click()} className={subButton}>
              🖼️ 別の写真を選ぶ
            </button>
          </div>
        </>
      )}

      <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-10 flex flex-col gap-2">
        <ActionError message={error} className="shadow-lg" />
        {busy && (
          <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-2.5 text-sm text-[var(--sub)] shadow-lg">
            {busy}
          </p>
        )}
        {result ? (
          <>
            <button type="button" disabled={!!busy} onClick={() => void save()} className={mainButton}>
              この写真で保存する
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                setError(null);
                setResult(null);
              }}
              className="w-full rounded-full border border-[var(--line)] bg-[var(--surface)] py-2.5 text-sm font-bold disabled:opacity-60"
            >
              四隅を合わせ直す
            </button>
          </>
        ) : (
          source &&
          quad && (
            <button type="button" disabled={!!busy} onClick={() => finishCrop(true)} className={mainButton}>
              この形で直す
            </button>
          )
        )}
      </div>
      {guard.dialog}
    </main>
  );
}
