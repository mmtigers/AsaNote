"use client";

import { SettingsMenu } from "@note/core/platform/components/SettingsMenu";

// 設定の入口。カテゴリをカードで並べる(表示は core の SettingsMenu)。
const items = [
  { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
  { href: "/settings/children", icon: "🧒", title: "お子さま", description: "登録・名前" },
  { href: "/settings/notifications", icon: "🔔", title: "通知", description: "リマインド・パートナー" },
  { href: "/settings/liaison", icon: "📝", title: "連絡メモ", description: "下書きの設定" },
  { href: "/export", icon: "💾", title: "データ", description: "書き出し(PDF・CSV)" },
  { href: "/settings/account", icon: "👤", title: "アカウント", description: "ログアウト・退会" },
  { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "シリーズのほかのアプリ" },
  { href: "/updates", icon: "🆕", title: "更新履歴", description: "これまでの更新" },
] as const;

export default function SettingsTopPage() {
  return <SettingsMenu items={items} />;
}
