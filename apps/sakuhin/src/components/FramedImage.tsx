import type { CSSProperties } from "react";
import type { FrameStyle } from "@/constants/works";

// 額縁に入れた作品(docs/SPEC.md §6)。額縁の見た目は globals.css の .frame。
// カラフルの額縁の色は hue(0〜359)で決める(作品の id などから決めて、同じ作品はいつも同じ色にする)。
export function FramedImage({
  src,
  alt,
  width,
  height,
  frame,
  hue = 140,
  large = false,
  className = "",
  style,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  frame: FrameStyle;
  hue?: number;
  large?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={`frame ${large ? "frame-large" : ""} ${className}`}
      data-frame={frame}
      style={{ ["--frame-hue" as string]: hue, ...style }}
    >
      <span className="frame-mat">
        {/* 写真は端末で作った data/blob の URL か、署名付き URL(Next の Image の最適化は通さない) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} />
      </span>
    </span>
  );
}

/** 文字列から、カラフルの額縁の色(0〜359)を決める。 */
export function hueFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}
