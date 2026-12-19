import Link from "next/link";
import { BackButton } from "./BackHeader";
import type { ReactNode } from "react";
import { Skeleton } from "./Skeleton";

export interface SettingsMenuItem {
  href: string;
  icon: string;
  title: string;
  /** 見出しの下の1行。中に何があるかを短く。 */
  description: string;
}

// 「設定」の入口(あさノート・よるノート共通)。カテゴリをカードにして2列に並べ、押すとカテゴリの画面へ移る。
// どのカテゴリを並べるかはアプリが決める(よるノートは「連絡メモ」が加わる)。
export function SettingsMenu({ items }: { items: readonly SettingsMenuItem[] }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <h1 className="text-lg font-bold">設定</h1>
      <ul className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex h-full flex-col gap-1 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm active:bg-[var(--surface-2)]"
            >
              <span aria-hidden="true" className="text-3xl leading-none">
                {item.icon}
              </span>
              <span className="mt-3 text-[15px] font-bold">{item.title}</span>
              <span className="text-xs text-[var(--sub)]">{item.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

// 設定の各カテゴリの画面の枠。上に「← 設定」と見出しを出し、ログインが要る画面では未ログイン時にログインへの導線を出す。
export function SettingsPage({
  title,
  description,
  requireLogin,
  signedIn,
  loading,
  children,
}: {
  title: string;
  description?: string;
  /** true のとき、未ログインなら中身の代わりにログインへの導線を出す。 */
  requireLogin: boolean;
  signedIn: boolean;
  /** 認証情報や初回のデータの読み込み中。スケルトンを出す。 */
  loading: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-6">
      <header className="flex flex-col gap-2">
        {/* 戻るの形・位置は、詳細画面の BackHeader とそろえる(#537)。設定の各画面からは、いつも設定へ戻る。 */}
        <BackButton href="/settings" />
        <h1 className="text-lg font-bold">{title}</h1>
        {description && <p className="text-xs text-[var(--sub)]">{description}</p>}
      </header>
      {loading ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-3" data-testid="settings-loading">
          <span className="sr-only">読み込み中</span>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : requireLogin && !signedIn ? (
        <section className="flex flex-col gap-4">
          <p className="text-sm text-[var(--sub)]">この設定を使うにはログインが必要です。</p>
          <Link
            href="/login"
            className="rounded-full bg-[var(--accent-strong)] py-3 text-center text-sm font-semibold text-[var(--accent-ink)]"
          >
            ログインする
          </Link>
        </section>
      ) : (
        children
      )}
    </main>
  );
}
