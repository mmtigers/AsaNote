"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Point, Quad } from "@/lib/image/perspective";

const CORNER_LABELS = ["左上", "右上", "右下", "左下"] as const;
const LOUPE_SIZE = 140;
const LOUPE_ZOOM = 3;
const KEY_STEP = 4;
// 写真を収める枠の高さ。画面の高さから、上のヘッダー・説明と、下のボタン・タブの分を引いた残り(小さい画面でも最低限の高さは確保する)。
// 「この形で直す」まで、スクロールせずに見えるようにするため、固定の 55vh ではなく画面の高さに合わせる。
const frameHeight = (reserved: string) => `clamp(14rem, calc(100dvh - ${reserved}), 55vh)`;

// 四隅合わせ(docs/SPEC.md §5.2)。写真の上に4つの点を出し、指で作品の角に合わせる。
// 点を動かしている間は、指で隠れる場所を拡大鏡で見せる。拡大鏡は指にかぶらないよう、点が写真の上半分なら
// 枠の下側の真ん中に、下半分なら上側の真ん中に出す。キーボードの矢印でも少しずつ動かせる。
// 写真は高さを固定した枠の中に収める。90°回して縦横が変わっても、下のボタンの位置が動かない。
// 座標は元の画像のピクセル単位で持ち、表示の大きさ(画面の幅)に合わせて換算する。
export function CornerCropper({
  source,
  quad,
  onChange,
  reserved = "28rem",
}: {
  source: HTMLCanvasElement;
  quad: Quad;
  onChange: (quad: Quad) => void;
  /** 写真の枠以外(見出し・説明・ボタン・タブ)が使う高さ。画面によって違う。 */
  reserved?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const [scale, setScale] = useState(1);
  const [dragging, setDragging] = useState<number | null>(null);

  // 元の画像を表示用の canvas へ写し、表示の大きさが変わったら換算の倍率を更新する。
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d")?.drawImage(source, 0, 0);
    const update = () => setScale(canvas.getBoundingClientRect().width / source.width || 1);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [source]);

  // 拡大鏡: 動かしている点のまわりを拡大して描く。
  useEffect(() => {
    if (dragging === null) return;
    const loupe = loupeRef.current;
    const ctx = loupe?.getContext("2d");
    if (!loupe || !ctx) return;
    const [x, y] = quad[dragging]!;
    const half = LOUPE_SIZE / LOUPE_ZOOM / 2 / scale;
    const size = LOUPE_SIZE * 2; // 高精細の画面向けに2倍で描く
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(source, x - half, y - half, half * 2, half * 2, 0, 0, size, size);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2 - 22);
    ctx.lineTo(size / 2, size / 2 + 22);
    ctx.moveTo(size / 2 - 22, size / 2);
    ctx.lineTo(size / 2 + 22, size / 2);
    ctx.stroke();
  }, [dragging, quad, scale, source]);

  function moveCorner(index: number, point: Point) {
    const clamped: Point = [
      Math.max(0, Math.min(source.width, point[0])),
      Math.max(0, Math.min(source.height, point[1])),
    ];
    onChange(quad.map((p, i) => (i === index ? clamped : p)) as unknown as Quad);
  }

  function pointFromEvent(event: PointerEvent<HTMLElement>): Point | null {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return [(event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale];
  }

  function onPointerDown(index: number, event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(index);
  }

  function onPointerMove(index: number, event: PointerEvent<HTMLButtonElement>) {
    if (dragging !== index) return;
    const point = pointFromEvent(event);
    if (point) moveCorner(index, point);
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const delta: Record<string, Point> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    const d = delta[event.key];
    if (!d) return;
    event.preventDefault();
    const [x, y] = quad[index]!;
    moveCorner(index, [x + d[0] / scale, y + d[1] / scale]);
  }

  // 動かしている点が写真の上半分なら下側に、下半分なら上側に出す(指から離す)。
  const loupeAtBottom = dragging === null ? null : quad[dragging]![1] < source.height / 2;

  return (
    <div className="relative flex touch-none select-none items-center justify-center" style={{ height: frameHeight(reserved) }} data-testid="cropper-frame">
      <div className="relative w-fit max-w-full">
        <canvas ref={canvasRef} className="block h-auto max-w-full rounded-xl" style={{ maxHeight: frameHeight(reserved) }} aria-label="作品の写真" role="img" />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 ${source.width} ${source.height}`}
          preserveAspectRatio="none"
        >
          <polygon
            points={quad.map((p) => p.join(",")).join(" ")}
            fill="rgba(61, 140, 92, 0.15)"
            stroke="#ffffff"
            strokeWidth={2 / scale}
            strokeDasharray={`${6 / scale} ${4 / scale}`}
          />
        </svg>
        {quad.map(([x, y], index) => (
          <button
            key={CORNER_LABELS[index]}
            type="button"
            aria-label={`${CORNER_LABELS[index]}の角(矢印キーで動かせます)`}
            onPointerDown={(event) => onPointerDown(index, event)}
            onPointerMove={(event) => onPointerMove(index, event)}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
            onKeyDown={(event) => onKeyDown(index, event)}
            className="absolute -ml-[22px] -mt-[22px] h-11 w-11 touch-none rounded-full"
            style={{ left: x * scale, top: y * scale }}
          >
            <span className="absolute inset-3 rounded-full border-[3px] border-[var(--accent)] bg-white shadow" />
          </button>
        ))}
      </div>
      {loupeAtBottom !== null && (
        <canvas
          ref={loupeRef}
          width={LOUPE_SIZE * 2}
          height={LOUPE_SIZE * 2}
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full border-[3px] border-white shadow-lg ${loupeAtBottom ? "bottom-2" : "top-2"}`}
          style={{ width: LOUPE_SIZE, height: LOUPE_SIZE }}
        />
      )}
    </div>
  );
}
