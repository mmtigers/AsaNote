"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(SPEC §6.3)。「収蔵する」は真ん中(2番目)の丸いボタン(あさノート・よるノートの「記録する」と同じ)。表示は core の BottomNav。さくひんノートには「入力途中の記録」が無いので、印は出さない。
const items = [
  { href: "/", label: "美術館", icon: "🖼️" },
  { href: "/collect", label: "収蔵する", icon: "📷", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
