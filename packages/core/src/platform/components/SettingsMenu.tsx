import Link from "next/link";
import { BackButton } from "./BackHeader";
import type { ReactNode } from "react";
import { Skeleton } from "./Skeleton";
import { SettingsLegalSection } from "./LegalLinks";

export interface SettingsMenuItem {
  href: string;
  icon: string;
  title: string;
  /** 見出しの下の1行。中に何があるかを短く。 */
  description: string;
}

/** 設定 › データ(書き出し)のパス。全ノートでこのパスにそろえる(#538)。 */
export const SETTINGS_DATA_HREF = "/settings/data";

/** 設定 › 使い方のパス。全ノートでこのパスにそろえる(#648)。設定タブの選択状態も保てる。 */
export const SETTINGS_HELP_HREF = "/settings/help";

/** 設定 › 使い方のカード。名前・アイコン・パスは全ノートで同じ(#648)。 */
export function settingsHelpItem(): SettingsMenuItem {
  return { href: SETTINGS_HELP_HREF, icon: "📖", title: "使い方", description: "基本の流れ・言葉の意味" };
}

/** 設定 › データのカード。名前・アイコン・パスは全ノートで同じにし、説明(何を書き出すか)だけアプリが渡す(#538)。 */
export function settingsDataItem(description: string): SettingsMenuItem {
  return { href: SETTINGS_DATA_HREF, icon: "💾", title: "データ", description };
}

// 全ノートに共通するカードの並び(#538)。ノートを行き来しても、同じカードが同じ順に並ぶようにする。
// ここに無いカード(連絡メモ・ゴミ箱・うちの会社をのぞく など、そのノートだけのもの)は、「通知」と「データ」の間に、渡した順で並べる。
// かでんノートの「うちのこと」は「自分の情報」と同じパス(/settings/me)なので、名前はそのままで同じ位置に並ぶ。
const COMMON_ORDER_BEFORE_APP = ["/settings/family", "/settings/children", "/settings/me", "/settings/notifications"] as const;
const COMMON_ORDER_AFTER_APP = [SETTINGS_DATA_HREF, SETTINGS_HELP_HREF, "/settings/account", "/settings/apps", "/updates"] as const;

function settingsRank(href: string): number {
  const before = (COMMON_ORDER_BEFORE_APP as readonly string[]).indexOf(href);
  if (before >= 0) return before;
  const after = (COMMON_ORDER_AFTER_APP as readonly string[]).indexOf(href);
  if (after >= 0) return COMMON_ORDER_BEFORE_APP.length + 1 + after;
  return COMMON_ORDER_BEFORE_APP.length;
}

/** カードを共通の並び(家族 → お子さま → 自分の情報 → 通知 → そのノートだけのもの → データ → 使い方 → アカウント → ほかのノート → 更新履歴)にする。 */
export function orderSettingsItems<T extends SettingsMenuItem>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index, rank: settingsRank(item.href) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}

// 「設定」の入口(おやノートを除く全ノート共通)。カテゴリをカードにして2列に並べ、押すとカテゴリの画面へ移る。
// どのカテゴリを並べるかはアプリが決め、並び順は core が共通の決まりにそろえる(orderSettingsItems。#538)。
export function SettingsMenu({ items }: { items: readonly SettingsMenuItem[] }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <h1 className="text-lg font-bold">設定</h1>
      <ul className="grid grid-cols-2 gap-3">
        {orderSettingsItems(items).map((item) => (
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
      {/* プライバシーポリシー・利用規約・お問い合わせ。設定から探す人のために、カードの下にも置く(#676)。 */}
      <SettingsLegalSection />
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
