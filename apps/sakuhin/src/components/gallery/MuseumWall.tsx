"use client";

import { useEffect, useRef, type ReactNode } from "react";

// 美術館の壁(docs/SPEC.md §6.2)。画面の幅いっぱいの漆喰の壁に、部屋の札と、作品を立てかけた木の棚。
// 見た目は globals.css の .museum-*(ダークモードでは、壁を暗くした夜の展示室)。
// スクロールに合わせて、額のガラスの映り込みが少し流れる(--glass-shift)。「動きを減らす」設定では動かさない。
export function MuseumWall({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      el.style.setProperty("--glass-shift", `${Math.round(window.scrollY * 0.35)}px`);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="museum-wall" data-testid="museum-wall">
      <div className="museum-sign">
        <p aria-hidden="true" className="museum-sign-eyebrow">
          展示室
        </p>
        <h2 className="museum-sign-title">{title}</h2>
        {subtitle && <p className="museum-sign-sub">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
