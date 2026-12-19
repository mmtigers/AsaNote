import type { ReactNode } from "react";

/** 読み込み中の灰色の枠。OS の「動きを減らす」設定のときは点滅させない(#541)。読み上げには出さない(まとめて SkeletonGroup が伝える)。 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded-lg bg-[var(--surface-2)] ${className}`} />;
}

/**
 * Skeleton を並べる外枠。読み上げに「読み込み中」と伝え、aria-busy を付ける(LoadingView と同じ。#541)。
 * 画面で Skeleton を出すときは、1つでもこの中に入れる。
 */
export function SkeletonGroup({ className = "flex flex-col gap-3", children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">読み込み中</span>
      {children}
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <SkeletonGroup>
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-16 w-full rounded-xl" />
      ))}
    </SkeletonGroup>
  );
}
