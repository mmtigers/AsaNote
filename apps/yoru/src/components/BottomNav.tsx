"use client";

import { BottomNav as BottomNavView } from "@note/core/platform/components/BottomNav";
import { useHasDraft } from "@/lib/draft";
import { requestRecordFlowReset } from "@/lib/recordFlowReset";

// 「記録する」(`/`)は真ん中(3番目)。primary を付けると、core の BottomNav が丸いボタンにする。
const items = [
  { href: "/timeline", label: "これまで", icon: "📅" },
  { href: "/stats", label: "傾向", icon: "📊" },
  { href: "/", label: "記録する", icon: "🌙", primary: true },
  { href: "/rules", label: "試したこと", icon: "💡" },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

// 表示は core の BottomNav。メニューの項目と、入力途中の記録・記録フローのリセットはアプリ側のものを渡す。
export function BottomNav() {
  const hasDraft = useHasDraft();
  return <BottomNavView items={items} hasDraft={hasDraft} onHomeReselect={requestRecordFlowReset} />;
}
