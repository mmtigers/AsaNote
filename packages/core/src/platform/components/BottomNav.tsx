"use client";

import Link from "next/link";
import { useRef } from "react";
import { usePathname } from "next/navigation";
import { guardLinkNavigate } from "./UnsavedChanges";
import type { ReactNode } from "react";
import { useToast } from "./Toast";

export interface BottomNavItem {
  href: string;
  label: string;
  icon: string;
  /** true の項目を、アクセント色の丸いボタンにしてバーの上へはみ出させる(1つだけ指定する想定)。 */
  primary?: boolean;
  /** true のとき、`href` の下の画面(例: /settings/family)でも、このタブを選ばれた状態にする。既定は完全一致。 */
  matchPrefix?: boolean;
  /**
   * タブの下の階層ではないが、このタブの中として扱う画面のパス(#535)。そのパスと、その下の画面(`/drink` なら `/drink/abc`)で、
   * このタブを選ばれた状態にする。例: 詳細の画面(お酒ノートの `/drink/[id]` は「これまで」)、更新履歴(`/updates` は「設定」)。
   */
  alsoActive?: readonly string[];
  /**
   * いまは押せない項目にするときの理由(#531)。渡すと、薄く出したうえで、押すとこの理由をトーストで知らせる(リンクにはしない)。
   * 読み上げでも、ラベルのあとに理由を読む。理由の無い「押せない枠」(準備中の場所取り)は作らない。
   */
  disabledReason?: string;
}

/** `pathname` が `base` そのものか、その下の画面か。 */
function isAtOrUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** いまの画面で、この項目を選ばれた状態にするか(#535)。 */
export function isBottomNavItemActive(item: BottomNavItem, pathname: string): boolean {
  if (pathname === item.href) return true;
  if (item.matchPrefix === true && pathname.startsWith(`${item.href}/`)) return true;
  return item.alsoActive?.some((base) => isAtOrUnder(pathname, base)) ?? false;
}

// 入力途中の記録があることを示す小さなドット。件数に意味はないので数字は出さない。
function DraftBadge({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] bg-[var(--accent)]" />
  );
}

// 片手操作前提のため画面下部に固定。iOSのホームインジケーター分もセーフエリアで確保する。
//
// 表示だけを持つ。メニューの項目・入力途中の記録の有無・ホームを再度押したときの処理は、アプリ側から渡す
// (`/` を「記録する」のホームとして扱う)。
//
// `primary` を付けた項目は、アクセント色の丸いボタンにしてバーの上へはみ出させる(あさノート・よるノートの「記録する」)。
// どの項目を丸くするか・真ん中に置くかはアプリが決める(両アプリとも5項目の3番目。かざるノートは使わない)。
// 使うアプリは、はみ出す分を、本文の下の余白(layout.tsx の pb-28)と、画面下に固定するトースト・ボタンの位置(bottom-28 など)で空けている。
// 丸の高さを変えたら、それらも合わせること。
export function BottomNav({
  items,
  hasDraft,
  onHomeReselect,
}: {
  items: readonly BottomNavItem[];
  hasDraft: boolean;
  /** 既にホーム(`/`)にいる状態で、ホームのタブを押したときに呼ぶ。 */
  onHomeReselect: () => void;
}) {
  const pathname = usePathname();
  // 押したタブ(onNavigate は押した要素を渡さないので、先に来る onClick で覚える)。
  const clicked = useRef<HTMLAnchorElement | null>(null);
  const toast = useToast();

  return (
    <nav aria-label="メインメニュー" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-sm [padding-bottom:env(safe-area-inset-bottom)] print:hidden">
      {/* ラベルは 12px(#535)。5項目でも1行に収まるよう、項目の間と左右の余白を詰め、折り返さない(いちばん長いのは5文字=60px)。 */}
      <ul className="mx-auto flex max-w-md items-end gap-0.5 px-1 py-1.5">
        {items.map((item) => {
          const active = isBottomNavItemActive(item, pathname);
          const isHome = item.href === "/";
          const isPrimary = item.primary === true;
          const disabled = item.disabledReason !== undefined;
          const showDraftBadge = isHome && hasDraft && !disabled;
          const icon: ReactNode = isPrimary ? (
            // 外側の白い縁(ring)でバーの線と切り離し、記録画面にいるときはさらに外側にアクセント色の輪(outline)を付ける。
            <span
              aria-hidden="true"
              data-testid="bottom-nav-primary"
              className={`relative -mt-5 mb-0.5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-2xl leading-none shadow-lg ring-4 ring-[var(--surface)] ${
                active && !disabled ? "outline-2 outline-offset-4 outline-[var(--accent)]" : ""
              }`}
            >
              {item.icon}
              <DraftBadge show={showDraftBadge} />
            </span>
          ) : (
            <span aria-hidden="true" className="relative text-lg leading-none">
              {item.icon}
              <DraftBadge show={showDraftBadge} />
            </span>
          );
          const base = `flex w-full flex-col items-center gap-0.5 whitespace-nowrap rounded-2xl text-xs ${isPrimary ? "pb-2" : "min-h-11 py-2"}`;
          if (disabled) {
            // 押せないことは見た目(薄く)と aria-disabled で伝え、押したら理由をトーストで出す(押しても何も起きない枠は作らない。#531)。
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <button
                  type="button"
                  aria-disabled="true"
                  onClick={() => toast(item.disabledReason ?? "")}
                  className={`${base} cursor-default text-[var(--sub)] opacity-45`}
                >
                  {icon}
                  {item.label}
                  <span className="sr-only">({item.disabledReason})</span>
                </button>
              </li>
            );
          }
          // 既にホームにいると `/` へのLinkでは画面が作り直されず、入力途中の画面がそのまま残ってしまう。
          // その場合だけ最初の画面へ戻すよう通知する。
          const resetRecordFlow = isHome && active ? onHomeReselect : undefined;
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                onClick={(e) => {
                  clicked.current = e.currentTarget;
                  resetRecordFlow?.();
                }}
                // 入力途中の画面があれば、移る前に確認する(#514)。「捨てる」を選んだら移る。
                onNavigate={(e) => guardLinkNavigate(e, clicked.current)}
                aria-current={active ? "page" : undefined}
                className={`${base} ${active ? `font-semibold text-[var(--accent-text)] ${isPrimary ? "" : "bg-[var(--accent-soft)]"}` : "text-[var(--sub)]"}`}
              >
                {icon}
                {item.label}
                {showDraftBadge && <span className="sr-only">(入力途中の記録があります)</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
