import type { ReactNode } from "react";

// 画面上部のヘッダー(docs/SPEC.md §5)。木の板。形は、ほかのノートの RecordHeader にそろえる。
export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="plank sticky top-0 z-10 border-b-2 border-black/15 px-4 pt-5 pb-3">
      <div className="mx-auto max-w-md">
        <h1 className="flex flex-wrap items-baseline gap-x-2">
          <span className="hand whitespace-nowrap text-xl font-bold">🏠 いえノート</span>
          <span className="whitespace-nowrap text-[13px] font-bold opacity-80">〜毎年の段取り帳〜</span>
        </h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </header>
  );
}
