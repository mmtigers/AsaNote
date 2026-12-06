import type { ReactNode } from "react";

// 画面上部のヘッダー(docs/SPEC.md §5)。形は、ほかのノートの RecordHeader にそろえる。
export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--bg)]/95 px-4 pt-5 pb-3 backdrop-blur-sm">
      <div className="mx-auto max-w-md">
        {/* タイトルは「ごはんノート 〜わが家の味を育てる〜」。狭い画面では、サブタイトルが次の行へ回る。 */}
        <h1 className="flex flex-wrap items-baseline gap-x-2 text-xl font-bold">
          <span className="whitespace-nowrap">🍚 ごはんノート</span>
          <span className="whitespace-nowrap text-[13px] font-bold text-[var(--sub)]">〜わが家の味を育てる〜</span>
        </h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </header>
  );
}
