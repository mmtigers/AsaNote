"use client";

import Link from "next/link";
import type { ReactNode } from "react";

// 記録が無いとき・絞り込みで0件のときの表示(#542)。何が起きているかの文に、次にすることのボタンを1つ添える。
// ボタンは、画面を移るなら href、その場で絞り込みをはずすなどなら onClick を渡す。
export type EmptyStateAction = { label: string; href: string } | { label: string; onClick: () => void };

export function EmptyState({
  title,
  description,
  action,
  className = "",
}: {
  title: ReactNode;
  /** 記録がたまると何が見えるか、などの補足(1〜2行)。 */
  description?: ReactNode;
  action?: EmptyStateAction;
  className?: string;
}) {
  const buttonClass =
    "mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--accent-strong)] px-5 text-sm font-semibold text-[var(--accent-ink)]";
  return (
    <div className={`rounded-3xl bg-[var(--surface-2)] px-4 py-6 text-center ${className}`}>
      <p className="text-sm text-[var(--ink)]">{title}</p>
      {description && <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sub)]">{description}</p>}
      {action &&
        ("href" in action ? (
          <Link href={action.href} className={buttonClass}>
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className={buttonClass}>
            {action.label}
          </button>
        ))}
    </div>
  );
}
