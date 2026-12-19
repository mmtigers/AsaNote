"use client";

import Link from "next/link";
import { useRef } from "react";
import { usePathname } from "next/navigation";
import { guardLinkNavigate } from "./UnsavedChanges";

export interface BottomNavItem {
  href: string;
  label: string;
  icon: string;
  /** true の項目を、アクセント色の丸いボタンにしてバーの上へはみ出させる(1つだけ指定する想定)。 */
  primary?: boolean;
  /** true のとき、`href` の下の画面(例: /settings/family)でも、このタブを選ばれた状態にする。既定は完全一致。 */
  matchPrefix?: boolean;
  /** true のとき、押せない「準備中」の枠として薄く出す(リンクにしない)。これから足す画面の場所を空けておくのに使う(ごはんノート)。 */
  upcoming?: boolean;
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

  return (
    <nav aria-label="メインメニュー" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-sm [padding-bottom:env(safe-area-inset-bottom)] print:hidden">
      <ul className="mx-auto flex max-w-md items-end gap-1 px-2 py-1.5">
        {/* ラベルの文字の大きさ(11px)は、下のタブの見直し(#535)で決めるため、ここでは変えない(#521)。 */}
        {items.map((item) => {
          const active = pathname === item.href || (item.matchPrefix === true && pathname.startsWith(`${item.href}/`));
          const isHome = item.href === "/";
          const isPrimary = item.primary === true;
          const showDraftBadge = isHome && hasDraft;
          // 既にホームにいると `/` へのLinkでは画面が作り直されず、入力途中の画面がそのまま残ってしまう。
          // その場合だけ最初の画面へ戻すよう通知する。
          const resetRecordFlow = isHome && active ? onHomeReselect : undefined;
          if (item.upcoming) {
            return (
              <li key={item.href} className="flex-1">
                <span aria-disabled="true" className="flex cursor-default flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] text-[var(--sub)] opacity-45">
                  <span aria-hidden="true" className="relative text-lg leading-none">
                    {item.icon}
                  </span>
                  {item.label}
                </span>
              </li>
            );
          }
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                onClick={(e) => {
                  clicked.current = e.currentTarget;
                  resetRecordFlow?.();
                }}
                // 入力途中の画面があれば、移る前に確認する(#514)。「捨てる」を選んだら移る。
                onNavigate={(e) => guardLinkNavigate(e, clicked.current)}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-2xl text-[11px] ${
                  isPrimary ? "pb-2" : "py-2"
                } ${active ? `font-semibold text-[var(--accent-text)] ${isPrimary ? "" : "bg-[var(--accent-soft)]"}` : "text-[var(--sub)]"}`}
              >
                {isPrimary ? (
                  // 外側の白い縁(ring)でバーの線と切り離し、記録画面にいるときはさらに外側にアクセント色の輪(outline)を付ける。
                  <span
                    aria-hidden="true"
                    data-testid="bottom-nav-primary"
                    className={`relative -mt-5 mb-0.5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-2xl leading-none shadow-lg ring-4 ring-[var(--surface)] ${
                      active ? "outline-2 outline-offset-4 outline-[var(--accent)]" : ""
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
                )}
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
