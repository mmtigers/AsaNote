"use client";

import { useEffect, useRef } from "react";
import { useModalBehavior } from "@note/core/platform/components/Dialog";

/**
 * 写真を画面いっぱいに拡大して見る(docs/SPEC.md §8。§11 Y35)。暗い背景に1枚を大きく出し、
 * 左右の矢印・スワイプ・キーボードの ← → で前後の写真へ、閉じるボタン・Esc で戻る。
 */
export function PhotoViewer({
  urls,
  index,
  onIndexChange,
  onClose,
}: {
  /** 表示用 URL(URL を取れなかった写真は undefined)。 */
  urls: readonly (string | undefined)[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const touchStart = useRef<number | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const count = urls.length;
  const hasPrev = index > 0;
  const hasNext = index < count - 1;

  // 開いたら閉じるボタンへ。Tab の閉じ込め・閉じたら元の写真へ戻す・Esc・背面のスクロールの固定は core の土台(#525)。
  const viewer = useRef<HTMLDivElement>(null);
  useModalBehavior(viewer, { onClose, initialFocusRef: closeButton });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
      else if (event.key === "ArrowRight" && index < count - 1) onIndexChange(index + 1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [index, count, onIndexChange]);

  const url = urls[index];
  return (
    <div
      ref={viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`写真 ${index + 1}/${count}`}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white outline-none"
      onTouchStart={(e) => {
        touchStart.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        const end = e.changedTouches[0]?.clientX;
        touchStart.current = null;
        if (start === null || end === undefined) return;
        const dx = end - start;
        if (dx > 50 && hasPrev) onIndexChange(index - 1);
        else if (dx < -50 && hasNext) onIndexChange(index + 1);
      }}
    >
      <div className="flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <span className="text-sm">
          {index + 1} / {count}
        </span>
        <button ref={closeButton} type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold">
          閉じる
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-[max(16px,env(safe-area-inset-bottom))]">
        {url ? (
          // 署名付き URL なので、next/image の最適化は使わない。
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`写真${index + 1}`} className="max-h-full max-w-full object-contain" />
        ) : (
          <p className="text-sm text-white/70">この写真は読み込めませんでした</p>
        )}
        {hasPrev && (
          <button
            type="button"
            aria-label="前の写真"
            onClick={() => onIndexChange(index - 1)}
            className="absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-xl"
          >
            ‹
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            aria-label="次の写真"
            onClick={() => onIndexChange(index + 1)}
            className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-xl"
          >
            ›
          </button>
        )}
      </div>
    </div>
  );
}
