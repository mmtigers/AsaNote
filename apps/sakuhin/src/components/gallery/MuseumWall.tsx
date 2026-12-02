import type { ReactNode } from "react";

// 美術館の壁(docs/SPEC.md §6.2)。漆喰の壁・ピクチャーレール・幅木と床を描き、作品を掛ける。
// 見た目は globals.css の .museum-*。
export function MuseumWall({ children }: { children: ReactNode }) {
  return (
    <div className="museum-wall" data-testid="museum-wall">
      <div aria-hidden="true" className="museum-rail" />
      <div className="museum-wall-body">{children}</div>
      <div aria-hidden="true" className="museum-floor" />
    </div>
  );
}
