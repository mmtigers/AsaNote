import type { CSSProperties } from "react";
import { FavoriteStar } from "@/components/FavoriteStar";
import type { FrameStyle } from "@/constants/works";

// 額縁に入れた作品(docs/SPEC.md §6)。額縁の見た目は globals.css の .frame。
// 右上の☆(お気に入りのオン・オフ)は、favorite を渡したときだけ出す。
export function FramedImage({
  src,
  alt,
  width,
  height,
  frame,
  favorite,
  large = false,
  className = "",
  style,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  frame: FrameStyle;
  /** お気に入りの☆。渡すと額縁の右上に出す(押すと onToggle)。 */
  favorite?: { on: boolean; onToggle: () => void; disabled?: boolean };
  large?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`frame ${large ? "frame-large" : ""} ${className}`} data-frame={frame} style={style}>
      <span className="frame-mat">
        {/* 写真は端末で作った data/blob の URL か、署名付き URL(Next の Image の最適化は通さない) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} />
      </span>
      {favorite && <FavoriteStar {...favorite} />}
    </span>
  );
}
