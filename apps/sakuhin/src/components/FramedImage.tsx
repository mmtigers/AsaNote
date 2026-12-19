import type { CSSProperties, ReactNode } from "react";
import { FavoriteStar } from "@/components/FavoriteStar";
import type { FrameStyle } from "@/constants/works";

type FavoriteProps = { on: boolean; onToggle: () => void; disabled?: boolean; workTitle?: string };

// 額縁(docs/SPEC.md §6.1)。見た目は globals.css の .frame-*。画像に焼き込まず、表示で付ける。
// 額縁は外側の縁・くぼみ・玉縁の3段、その内側に台紙(面取りの窓)と作品。作品には紙の質感とガラスの映り込みを重ねる。
// 写真が無いとき(読み込めない・読み込み中)も、children に代わりの中身を入れて同じ枠を出す。
export function FrameShell({
  frame,
  favorite,
  large = false,
  className = "",
  style,
  label,
  children,
}: {
  frame: FrameStyle;
  /** お気に入りの☆。渡すと額縁の右上に出す(押すと onToggle)。 */
  favorite?: FavoriteProps;
  large?: boolean;
  className?: string;
  style?: CSSProperties;
  /** 写真が無いときの、枠の読み上げ名。 */
  label?: string;
  children: ReactNode;
}) {
  return (
    <span className={`frame ${large ? "frame-large" : ""} ${className}`} data-frame={frame} style={style} aria-label={label}>
      <span className="frame-cove">
        <span className="frame-bead">
          <span className="frame-mat">
            <span className="frame-bevel">
              <span className="frame-art">
                {children}
                <span aria-hidden="true" className="frame-grain" />
                <span aria-hidden="true" className="frame-glass" />
              </span>
            </span>
          </span>
        </span>
      </span>
      {favorite && <FavoriteStar {...favorite} />}
    </span>
  );
}

// 額縁に入れた作品の写真。右上の☆(お気に入りのオン・オフ)は、favorite を渡したときだけ出す。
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
  favorite?: FavoriteProps;
  large?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <FrameShell frame={frame} favorite={favorite} large={large} className={className} style={style}>
      {/* 写真は端末で作った data/blob の URL か、署名付き URL(Next の Image の最適化は通さない) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} />
    </FrameShell>
  );
}
