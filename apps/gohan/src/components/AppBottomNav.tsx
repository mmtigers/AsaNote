"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(docs/SPEC.md §5・G9)。左の丸いボタンが図鑑、右が設定。押しても何も起きない「更新予定」の枠は置かない(#531)。
// 「記録する」のタブは持たず、各レシピから記録する。表示は core の BottomNav。
// レシピ・料理中・直す・記録の画面は「図鑑」の中、更新履歴(/updates)は「設定」の中として扱う(#535)。
const items = [
  { href: "/", label: "図鑑", icon: "📖", primary: true, alsoActive: ["/recipe", "/cook", "/edit", "/record"] },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
