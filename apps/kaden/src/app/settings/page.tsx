"use client";

import { SettingsMenu, settingsDataItem, settingsHelpItem } from "@note/core/platform/components/SettingsMenu";

// 設定の入口(docs/SPEC.md v0.4)。カテゴリをカードで並べる(並び順は全ノート共通。#538。表示は core の SettingsMenu。ほかのノートと同じ形)。
const items = [
  { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
  { href: "/settings/me", icon: "🏠", title: "うちのこと", description: "おうちの名前・あなたの名前・家族の人数" },
  { href: "/settings/company", icon: "🏢", title: "うちの会社をのぞく", description: "うらメニュー" },
  settingsDataItem("書き出し・読み込み"),
  settingsHelpItem(),
  { href: "/settings/account", icon: "👤", title: "アカウント", description: "ログアウト・退会" },
  { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "シリーズのほかのアプリ" },
  { href: "/updates", icon: "🆕", title: "更新履歴", description: "これまでの更新" },
] as const;

export default function SettingsTopPage() {
  return <SettingsMenu items={items} />;
}
