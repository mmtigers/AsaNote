import type { ReactNode } from "react";

// 画面上部のヘッダー(SPEC §6.2)。形は、ほかのノートの RecordHeader にそろえる。
// 2段目には、画面の名前や「← もどる」を置く。
export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--bg)]/95 px-4 pt-5 pb-3 backdrop-blur-sm">
      <div className="mx-auto max-w-md">
        {/* タイトルは「ゆめノート 〜いつかやりたいこと〜」。狭い画面では、サブタイトルが次の行へ回る。 */}
        <h1 className="flex flex-wrap items-baseline gap-x-2 text-xl font-bold">
          <span className="whitespace-nowrap">💭 ゆめノート</span>
          <span className="whitespace-nowrap text-[13px] font-bold text-[var(--sub)]">〜いつかやりたいこと〜</span>
        </h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </header>
  );
}
