import type { CSSProperties, ReactNode } from "react";
import { BALLOON_COLORS, type BalloonColor } from "@/lib/dreams";

export function balloonHex(color: BalloonColor): string {
  return BALLOON_COLORS.find((c) => c.value === color)?.hex ?? "#5fb0e8";
}

/** 風船の玉の部分(絵文字が入る)。色はインラインで渡す(結び目の三角も同じ色にする)。 */
export function BalloonBall({
  color,
  emoji,
  size = "normal",
  scale,
}: {
  color: BalloonColor;
  emoji: string;
  size?: "normal" | "small" | "thumb";
  /** 足す画面の見本で、書くほどふくらませる倍率。 */
  scale?: number;
}) {
  const hex = balloonHex(color);
  const style: CSSProperties & Record<"--balloon", string> = { backgroundColor: hex, "--balloon": hex };
  if (scale !== undefined) style.transform = `scale(${scale})`;
  const sizeClass = size === "small" ? " is-small" : size === "thumb" ? " is-thumb" : "";
  return (
    <span className={`yume-ball${sizeClass}`} style={style} aria-hidden="true">
      {emoji}
    </span>
  );
}

/** ひもつきの風船。name を渡すと、ひもの下に名札を出す。 */
export function Balloon({
  color,
  emoji,
  motion = "none",
  small = false,
  name,
  delaySeconds,
}: {
  color: BalloonColor;
  emoji: string;
  /** floating: 空でゆっくり揺れる。tied: 地面でひもにつながれて揺れる。 */
  motion?: "none" | "floating" | "tied";
  small?: boolean;
  name?: ReactNode;
  delaySeconds?: number;
}) {
  const motionClass = motion === "floating" ? " is-floating" : motion === "tied" ? " is-tied" : "";
  return (
    <span className={`yume-bl${motionClass}`} style={delaySeconds !== undefined ? { animationDelay: `${delaySeconds}s` } : undefined}>
      <BalloonBall color={color} emoji={emoji} size={small ? "small" : "normal"} />
      <span className="yume-str" style={small ? { height: 10 } : undefined} />
      {name !== undefined && <span className="yume-bl-name">{name}</span>}
    </span>
  );
}
