"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentType, ReactNode } from "react";

// 「← もどる」の共通の形(#537)。どの画面でも、画面の上の同じ位置・同じ形(枠付きの丸いボタン。押せる高さ 44px)にそろえる。

const BACK_BUTTON_CLASS =
  "inline-flex min-h-11 flex-none items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]";

/**
 * 戻るボタン。
 * - `href` を渡すと、いつもその画面へ移る(リンク)。
 * - 渡さないと、履歴があれば1つ戻り、無ければ `fallbackHref` へ移る(ホーム画面に追加した PWA で、直接開いたとき)。
 */
export function BackButton({
  href,
  replace,
  fallbackHref = "/",
  label = "← もどる",
}: {
  href?: string;
  /** href のとき、履歴を積まずに移る(料理中の画面など、戻ったときに同じ画面を2度通らないように)。 */
  replace?: boolean;
  fallbackHref?: string;
  label?: string;
}) {
  if (href) {
    return (
      <Link href={href} replace={replace} className={`self-start ${BACK_BUTTON_CLASS}`}>
        {label}
      </Link>
    );
  }
  return <HistoryBackButton fallbackHref={fallbackHref} label={label} />;
}

function HistoryBackButton({ fallbackHref, label }: { fallbackHref: string; label: string }) {
  const router = useRouter();
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push(fallbackHref))} className={`self-start ${BACK_BUTTON_CLASS}`}>
      {label}
    </button>
  );
}

/**
 * ヘッダーの2段目に「← もどる」と画面の名前を出す。外枠(アプリ名・木の板などの AppHeader)は各アプリから `frame` で渡す。
 * 戻り先は履歴(無ければ `backHref`)。`href` を渡すと、いつもその画面へ移る。
 */
export function BackHeader({
  title,
  backHref = "/",
  href,
  replace,
  label,
  action,
  frame: Frame,
}: {
  title: string;
  backHref?: string;
  href?: string;
  replace?: boolean;
  label?: string;
  action?: ReactNode;
  frame?: ComponentType<{ children?: ReactNode }>;
}) {
  const row = (
    <div className="flex min-w-0 items-center gap-2.5">
      <BackButton href={href} replace={replace} fallbackHref={backHref} label={label} />
      <p className="min-w-0 flex-1 truncate text-[15px] font-bold">{title}</p>
      {action}
    </div>
  );
  return Frame ? <Frame>{row}</Frame> : row;
}
