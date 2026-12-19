"use client";

import { useEffect, useRef, type ReactNode } from "react";

// 小さな共通部品(docs/SPEC.md §5.3・§5.4)。角は控えめ(カード12・ボタン10・チップ8・札4)、押せる所は高さ44px以上。

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex-none whitespace-nowrap rounded-lg border px-[13px] py-1.5 text-[14px] leading-6 ${on ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"}`}
    >
      {children}
    </button>
  );
}

/** 左に項目名、右にチップを横スクロールで1行(折り返さない)。観たい・観た・ランキングで同じ形。 */
export function FilterRow<T extends string | number>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<readonly [T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="-mr-4 flex items-center gap-2">
      <span className="w-[4em] flex-none text-[13px] text-[var(--sub)]">{label}</span>
      <div className="my-[3px] flex gap-1.5 overflow-x-auto pr-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {options.map(([v, l]) => (
          <Chip key={String(v)} on={value === v} onClick={() => onChange(v)}>
            {l}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function Tag({ tone = "accent", children }: { tone?: "accent" | "gray" | "warn"; children: ReactNode }) {
  const cls = tone === "warn" ? "bg-[var(--amber-soft)] text-[var(--amber-text)]" : tone === "gray" ? "bg-[var(--line)] text-[var(--sub)]" : "bg-[var(--accent-soft)] text-[var(--accent-text)]";
  return <span className={`mr-1 mt-1 inline-block rounded-[4px] px-[7px] text-[12px] leading-[21px] ${cls}`}>{children}</span>;
}

export function PrimaryButton({ children, onClick, ghost, small, disabled, className = "" }: { children: ReactNode; onClick: () => void; ghost?: boolean; small?: boolean; disabled?: boolean; className?: string }) {
  const base = small ? "min-h-9 px-3.5 text-[13px]" : "min-h-11 px-4";
  const look = ghost ? "bg-transparent text-[var(--accent-text)] shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-[var(--accent-strong)] text-[var(--accent-ink)]";
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`rounded-[10px] font-bold disabled:opacity-50 ${base} ${look} ${className}`}>
      {children}
    </button>
  );
}

export function PlainButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 rounded-[10px] px-2.5 text-[var(--sub)]">
      {children}
    </button>
  );
}

/** 下から出るシート(記録の入力・どっちがよかった?・おまかせ)。外側を押すと閉じる。 */
export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/45" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className="mx-auto max-h-[90vh] w-full max-w-md overflow-auto rounded-t-2xl bg-[var(--surface)] px-4 pb-7 pt-[18px]">
        {children}
      </div>
    </div>
  );
}

let openFullPages = 0;
const hasPageEntry = () => !!(window.history.state as { eigaPage?: number } | null)?.eigaPage;

/**
 * 全画面の画面(映画・観た記録)。もどるは親指の届く下のバーの左、主な操作は右(docs/SPEC.md §5)。
 * 端末の「戻る」でも閉じられるよう、開くときに履歴を1つ積む。
 */
export function FullPage({ children, onClose, action }: { children: ReactNode; onClose: () => void; action?: { label: string; onClick: () => void; disabled?: boolean } }) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    openFullPages += 1;
    // 全画面から別の全画面に移るときは、積んである履歴をそのまま使う。
    if (!hasPageEntry()) {
      try {
        window.history.pushState({ eigaPage: 1 }, "");
      } catch {
        // 履歴を積めなくても、もどるボタンで閉じられる
      }
    }
    const onPop = () => closeRef.current();
    window.addEventListener("popstate", onPop);
    return () => {
      openFullPages -= 1;
      window.removeEventListener("popstate", onPop);
      // 履歴を戻すのは、次の全画面が無いと分かってから(すぐ back() すると、遅れて届く popstate が次の全画面を閉じる)。
      setTimeout(() => {
        if (openFullPages === 0 && hasPageEntry()) window.history.back();
      }, 0);
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[15] overflow-auto bg-[var(--bg)]">
      <div className="mx-auto max-w-md px-4 pb-28 pt-4">{children}</div>
      <div className="fixed inset-x-0 bottom-0 z-[16] border-t border-[var(--line)] bg-[var(--surface)] px-3.5 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <div className="mx-auto flex max-w-md gap-2.5">
          <button type="button" onClick={onClose} className="h-[52px] flex-1 rounded-[10px] bg-transparent text-[17px] font-bold text-[var(--ink)] shadow-[inset_0_0_0_1px_var(--line)]">
            ← もどる
          </button>
          {action && (
            <button type="button" disabled={action.disabled} onClick={action.onClick} className="h-[52px] flex-[1.4] rounded-[10px] bg-[var(--accent-strong)] text-[17px] font-bold text-[var(--accent-ink)] disabled:opacity-50">
              {action.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
