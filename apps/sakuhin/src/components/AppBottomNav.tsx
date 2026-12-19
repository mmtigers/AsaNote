"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(SPEC §6.3)。「収蔵する」は真ん中(2番目)の丸いボタン(あさノート・よるノートの「記録する」と同じ)。表示は core の BottomNav。かざるノートには「入力途中の記録」が無いので、印は出さない。
// 作品の画面(/work)は「美術館」の中、更新履歴(/updates)は「設定」の中として扱う(#535)。
const items = [
  { href: "/", label: "美術館", icon: "🖼️", alsoActive: ["/work"] },
  { href: "/collect", label: "収蔵する", icon: "📷", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

export function AppBottomNav() {
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
