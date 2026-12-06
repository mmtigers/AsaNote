"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(docs/SPEC.md §5・G9)。左は「更新予定」の空き枠(押せない)、真ん中の丸いボタンが図鑑、右が設定。
// 「記録する」のタブは持たず、各レシピから記録する。表示は core の BottomNav。
const items = [
  { href: "#upcoming", label: "更新予定", icon: "🔒", upcoming: true },
  { href: "/", label: "図鑑", icon: "📖", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
