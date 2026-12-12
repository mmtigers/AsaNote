import type { ReactNode } from "react";

// 画面上部のヘッダー(docs/SPEC.md §5)。薄い面に、エアメールの斜めの縞。形は、ほかのノートのヘッダーにそろえる。
export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar sticky top-0 z-10">
      <div className="mailstripe" aria-hidden="true" />
      <div className="mx-auto max-w-md px-4 pt-3 pb-3">
        <h1 className="flex flex-wrap items-baseline gap-x-2">
          <span className="hand whitespace-nowrap text-xl font-bold">🧳 たびノート</span>
          <span className="whitespace-nowrap text-[13px] font-bold text-[var(--sub)]">〜うちのスタンプ帳〜</span>
        </h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </header>
  );
}
