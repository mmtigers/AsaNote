"use client";

import { SettingsMenu, settingsHelpItem } from "@note/core/platform/components/SettingsMenu";

// 設定の入口。カテゴリをカードで並べる(並び順は全ノート共通。#538。表示は core の SettingsMenu。あさノート・よるノートと同じ形)。
const items = [
  { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
  { href: "/settings/children", icon: "🧒", title: "お子さま", description: "登録・名前・館の名前" },
  { href: "/settings/trash", icon: "🗑️", title: "ゴミ箱", description: "削除した作品を戻す・完全に消す" },
  settingsHelpItem(),
  { href: "/settings/account", icon: "👤", title: "アカウント", description: "ログアウト・退会" },
  { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "シリーズのほかのアプリ" },
  { href: "/updates", icon: "🆕", title: "更新履歴", description: "これまでの更新" },
] as const;

export default function SettingsTopPage() {
  return <SettingsMenu items={items} />;
}
