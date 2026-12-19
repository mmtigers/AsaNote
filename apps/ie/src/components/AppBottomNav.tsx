"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(docs/SPEC.md §5)。左が毎年のこと(一覧)、真ん中の丸いボタンが「きょう」(ホーム。今月やること)、右が設定。
// 表示は core の BottomNav。木の板の見た目は globals.css。
const items = [
  { href: "/items", label: "毎年のこと", icon: "🗓", matchPrefix: true },
  { href: "/", label: "きょう", icon: "🏠", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
