"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const LINE = 32;

/**
 * 手書きノートの紙(docs/SPEC.md §5)。罫線は32pxごと。高さがまちまちな子(写真・表・折りたたみ)の後ろに余白を足して、
 * 次の行が罫線に乗るようにする(書体の読み込み・幅の変化・折りたたみの開閉のたびに測り直す)。
 */
export function Notebook({ children, className = "", label }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    let frame = 0;
    const snap = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const child of Array.from(root.children) as HTMLElement[]) {
          child.style.marginBottom = "0px";
          const h = child.offsetHeight;
          if (h) child.style.marginBottom = `${(LINE - (h % LINE)) % LINE}px`;
        }
      });
    };
    snap();
    const resize = new ResizeObserver(snap);
    for (const child of Array.from(root.children)) resize.observe(child);
    const mutation = new MutationObserver(() => {
      resize.disconnect();
      for (const child of Array.from(root.children)) resize.observe(child);
      snap();
    });
    mutation.observe(root, { childList: true });
    root.addEventListener("toggle", snap, true);
    void document.fonts?.ready.then(snap);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      root.removeEventListener("toggle", snap, true);
    };
  }, []);

  return (
    <div ref={ref} className={`notebook ${className}`} aria-label={label}>
      {children}
    </div>
  );
}
