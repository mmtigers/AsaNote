"use client";

import { BottomNav } from "@note/core/components/BottomNav";

// 下のタブ(SPEC §6.2)。「足す」は真ん中の丸いボタン(ほかのノートの「記録する」「収蔵する」と同じ)。表示は core の BottomNav。
// 入力途中の下書きの印は、下書きを作るとき(§13 の 6)に出す。
const items = [
  { href: "/", label: "ゆめ", icon: "💭" },
  { href: "/add", label: "足す", icon: "＋", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
