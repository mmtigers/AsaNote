"use client";

import { useState } from "react";
import { FramedImage } from "@/components/FramedImage";
import type { FrameStyle } from "@/constants/works";

/** 初回は「full」(約3.0秒)、同じ画面での2回目以降(続けて収蔵する)は「short」(約1.4秒)。 */
export type CollectedVariant = "full" | "short";

// 収蔵の完了(docs/SPEC.md §5.6)。写真が額縁に収まり、美術館の壁に掛かり、札が付いて「収蔵」の判子が押される。
// 動きは globals.css の .collected-*。「動きを減らす」設定では動かさず、完成の姿をすぐ出す。舞台をタップすると演出を飛ばす。
export function CollectedStage({
  src,
  title,
  madeOn,
  width,
  height,
  frame,
  variant,
}: {
  src: string;
  title: string;
  madeOn: string;
  width: number;
  height: number;
  frame: FrameStyle;
  variant: CollectedVariant;
}) {
  const [skipped, setSkipped] = useState(false);
  const name = title.trim() || "無題";

  return (
    <div
      className={`collected-stage ${skipped ? "is-skipped" : ""}`}
      data-testid="collected-stage"
      data-variant={variant}
      onPointerDown={() => setSkipped(true)}
    >
      <div aria-hidden="true" className="collected-light" />
      <div className="collected-wrap">
        {/* 最終の大きさの場所を確保する(額装の途中で、まわりの配置が動かないように) */}
        <div aria-hidden="true" className="collected-spacer">
          <FramedImage src={src} alt="" width={width} height={height} frame={frame} />
        </div>
        <span aria-hidden="true" className="collected-nail" />
        <div aria-hidden="true" className="collected-shadow" />
        <div className="collected-hang">
          <svg aria-hidden="true" className="collected-cord" viewBox="0 0 100 28" preserveAspectRatio="none">
            <polyline points="6,28 50,0 94,28" />
          </svg>
          <div className="collected-work" data-testid="collected-work" data-frame={frame}>
            <FramedImage src={src} alt={name} width={width} height={height} frame={frame} />
            {frame === "gold" && (
              <>
                <span aria-hidden="true" className="collected-spark collected-spark-1">
                  ✦
                </span>
                <span aria-hidden="true" className="collected-spark collected-spark-2">
                  ✦
                </span>
                <span aria-hidden="true" className="collected-spark collected-spark-3">
                  ✦
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="collected-plaque">
        <p className="collected-plaque-title">{name}</p>
        <p className="collected-plaque-date">{madeOn.replace(/-/g, "/")}</p>
        <span className="collected-stamp">収蔵</span>
      </div>
    </div>
  );
}
