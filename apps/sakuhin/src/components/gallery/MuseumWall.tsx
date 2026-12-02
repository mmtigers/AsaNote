"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** 扉の演出の種類。full = 館に入る・館を切り替える(約1.6秒)、short = 部屋を切り替える(約0.8秒)。 */
export type DoorVariant = "full" | "short";

const DOOR_MS: Record<DoorVariant, number> = { full: 1700, short: 900 };

// 美術館の壁(docs/SPEC.md §6.2)。漆喰の壁・ピクチャーレール・幅木と床を描き、作品を掛ける。
// door があるときは、壁の上に木の両開きの扉を重ね、左右に開いて作品が現れる。
// 動きは globals.css の .museum-door。「動きを減らす」設定のときは扉を出さない。扉をタップすると飛ばす。
export function MuseumWall({
  children,
  doorId,
  doorVariant,
  museumName,
  onDoorDone,
}: {
  children: ReactNode;
  /** 扉を出すたびに変える値。null なら扉は出さない。 */
  doorId: number | null;
  doorVariant: DoorVariant;
  museumName: string;
  onDoorDone: () => void;
}) {
  return (
    <div className="museum-wall" data-testid="museum-wall">
      <div aria-hidden="true" className="museum-rail" />
      <div className="museum-wall-body">{children}</div>
      <div aria-hidden="true" className="museum-floor" />
      {doorId !== null && <MuseumDoor key={doorId} variant={doorVariant} museumName={museumName} onDone={onDoorDone} />}
    </div>
  );
}

function MuseumDoor({ variant, museumName, onDone }: { variant: DoorVariant; museumName: string; onDone: () => void }) {
  // onDone は毎回作り直される関数なので、ref で持つ(再描画でタイマーをやり直さない)。
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    const timer = setTimeout(() => doneRef.current(), DOOR_MS[variant]);
    return () => clearTimeout(timer);
  }, [variant]);

  return (
    <div aria-hidden="true" className="museum-door" data-testid="museum-door" data-variant={variant} onPointerDown={onDone}>
      <div className="museum-door-leaf museum-door-left" />
      <div className="museum-door-leaf museum-door-right" />
      {variant === "full" && <div className="museum-door-plate" data-name={museumName} />}
    </div>
  );
}
