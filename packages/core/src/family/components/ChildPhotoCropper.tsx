"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  cropBitmapToJpeg,
  cropRectFromView,
  DEFAULT_AVATAR_CROP_VIEW,
  loadAvatarBitmap,
  MAX_AVATAR_ZOOM,
  type AvatarCropView,
} from "../db/childAvatars";

const FRAME_PX = 288;
const CANVAS_PX = FRAME_PX * 2;
/** ここで切り抜いた結果は、保存時にもう一度小さくされる(makeAvatarBlob)。二重の劣化を避けるため、やや大きく・高画質で渡す。 */
const OUTPUT_MAX = 512;
const OUTPUT_QUALITY = 0.95;
const WHEEL_STEP = 1.0015;
const KEY_MOVE = 0.02;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

// 顔写真の範囲指定(丸い枠の中で、ドラッグで位置合わせ・ピンチ/ホイール/つまみで拡大)。
// 「決める」で、選んだ範囲を正方形の JPEG にした File を返す。保存の段取りは、これまでどおり(正方形に切って小さくする)。
export function ChildPhotoCropper({
  file,
  onDone,
  onCancel,
}: {
  file: File;
  onDone: (cropped: File) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<AvatarCropView>(DEFAULT_AVATAR_CROP_VIEW);
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    let cancelled = false;
    let loaded: ImageBitmap | null = null;
    loadAvatarBitmap(file).then(
      (b) => {
        if (cancelled) return b.close();
        loaded = b;
        setBitmap(b);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "この写真は読み込めませんでした。別の写真を選んでください");
      },
    );
    return () => {
      cancelled = true;
      loaded?.close();
    };
  }, [file]);

  // Escape で閉じる。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !bitmap) return;
    const crop = cropRectFromView(bitmap.width, bitmap.height, view);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, crop.x, crop.y, crop.size, crop.size, 0, 0, CANVAS_PX, CANVAS_PX);
  }, [bitmap, view]);

  const setZoom = useCallback((zoom: number) => {
    setView((v) => ({ ...v, zoom: clamp(zoom, 1, MAX_AVATAR_ZOOM) }));
  }, []);

  const pan = useCallback(
    (dxPx: number, dyPx: number) => {
      if (!bitmap) return;
      const current = viewRef.current;
      const { size } = cropRectFromView(bitmap.width, bitmap.height, current);
      const perPx = size / FRAME_PX;
      setView({
        ...current,
        cx: clamp(current.cx - (dxPx * perPx) / bitmap.width, 0, 1),
        cy: clamp(current.cy - (dyPx * perPx) / bitmap.height, 0, 1),
      });
    },
    [bitmap],
  );

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinchStart.current = pointers.current.size === 2 ? { distance: distance(), zoom: viewRef.current.zoom } : null;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(event.pointerId);
    if (!prev) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      if (pinchStart.current.distance > 0) setZoom(pinchStart.current.zoom * (distance() / pinchStart.current.distance));
    } else if (pointers.current.size === 1) {
      pan(event.clientX - prev.x, event.clientY - prev.y);
    }
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    pinchStart.current = null;
  };

  // ホイールは passive だと preventDefault できない(ページが動いてしまう)ので、枠に直接つなぐ。
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom(viewRef.current.zoom * WHEEL_STEP ** -event.deltaY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoom]);

  const decide = async () => {
    if (!bitmap || busy) return;
    setBusy(true);
    try {
      const blob = await cropBitmapToJpeg(bitmap, cropRectFromView(bitmap.width, bitmap.height, view), OUTPUT_MAX, OUTPUT_QUALITY);
      onDone(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "この写真は読み込めませんでした。別の写真を選んでください");
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="顔写真の範囲を決める" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onCancel}>
      <div className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5" onClick={(event) => event.stopPropagation()}>
        <p className="text-sm font-bold text-[var(--ink)]">顔写真の範囲を決める</p>
        <p className="mt-1 text-xs text-[var(--sub)]">ドラッグで位置を合わせ、ピンチ・つまみで拡大できます。丸い枠の中が顔写真になります。</p>
        {error ? (
          <p role="alert" className="mt-4 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : (
          <>
            <div
              ref={frameRef}
              role="group"
              aria-label="写真の表示範囲。矢印キーで動かせます"
              tabIndex={0}
              className="relative mx-auto mt-4 touch-none select-none overflow-hidden rounded-lg bg-[var(--surface-2)] focus:ring-2 focus:ring-[var(--accent)]"
              style={{ width: FRAME_PX, height: FRAME_PX, maxWidth: "100%" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              onKeyDown={(event) => {
                const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                const m = move[event.key];
                if (!m || !bitmap) return;
                event.preventDefault();
                setView((v) => ({ ...v, cx: clamp(v.cx + m[0] * KEY_MOVE, 0, 1), cy: clamp(v.cy + m[1] * KEY_MOVE, 0, 1) }));
              }}
            >
              <canvas ref={canvasRef} width={CANVAS_PX} height={CANVAS_PX} className="h-full w-full" />
              {/* 丸の外を暗くして、顔写真として切り取られる範囲を示す */}
              <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 999px rgba(0,0,0,0.45)", outline: "2px solid rgba(255,255,255,0.9)" }} />
            </div>
            <label className="mt-4 flex items-center gap-3 text-xs text-[var(--sub)]">
              拡大
              <input
                type="range"
                min={1}
                max={MAX_AVATAR_ZOOM}
                step={0.01}
                value={view.zoom}
                aria-label="拡大"
                onChange={(event) => setZoom(Number(event.target.value))}
                className="flex-1"
              />
            </label>
          </>
        )}
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={onCancel} className="flex-1 rounded-full bg-[var(--surface-2)] py-3 text-sm font-semibold text-[var(--ink)] focus:ring-2 focus:ring-[var(--accent)]">
            キャンセル
          </button>
          <button
            type="button"
            onClick={decide}
            disabled={!bitmap || busy}
            className="flex-1 rounded-full bg-[var(--accent-strong)] py-3 text-sm font-semibold text-[var(--accent-ink)] focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-50"
          >
            決める
          </button>
        </div>
      </div>
    </div>
  );
}
