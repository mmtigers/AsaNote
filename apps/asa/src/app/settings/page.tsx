"use client";

import { SettingsMenu, settingsDataItem, settingsHelpItem } from "@note/core/platform/components/SettingsMenu";

// 設定の入口。カテゴリをカードで並べる(並び順は全ノート共通。#538。表示は core の SettingsMenu)。
const items = [
  { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
  { href: "/settings/children", icon: "🧒", title: "お子さま", description: "登録・名前" },
  { href: "/settings/notifications", icon: "🔔", title: "通知", description: "リマインド・パートナー" },
  settingsDataItem("書き出し(PDF・CSV)"),
  settingsHelpItem(),
  { href: "/settings/account", icon: "👤", title: "アカウント", description: "ログアウト・退会" },
  // 「試したこと」は下のタブから外したので、設定から開けるようにする(#554)。
  { href: "/rules", icon: "💡", title: "試したこと", description: "試したこと・検討事項" },
  { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "シリーズのほかのアプリ" },
  { href: "/updates", icon: "🆕", title: "更新履歴", description: "これまでの更新" },
] as const;

export default function SettingsTopPage() {
  return <SettingsMenu items={items} />;
}
