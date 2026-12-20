"use client";

import { SettingsMenu, settingsDataItem, settingsHelpItem } from "@note/core/platform/components/SettingsMenu";

// 設定の入口(SPEC §6)。カテゴリをカードで並べる(並び順は全ノート共通。#538。表示は core の SettingsMenu。ほかのノートと同じ形)。
const items = [
  { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
  { href: "/settings/children", icon: "🧒", title: "お子さま", description: "名前・誕生日" },
  { href: "/settings/me", icon: "🙂", title: "自分の情報", description: "呼び名・生まれ年" },
  settingsDataItem("書き出し(CSV・Markdown)"),
  settingsHelpItem(),
  { href: "/settings/account", icon: "👤", title: "アカウント", description: "ログアウト・退会" },
  { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "シリーズのほかのアプリ" },
  { href: "/updates", icon: "🆕", title: "更新履歴", description: "これまでの更新" },
] as const;

export default function SettingsTopPage() {
  return <SettingsMenu items={items} />;
}
