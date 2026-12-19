"use client";

import { BottomNav as BottomNavView } from "@note/core/platform/components/BottomNav";
import { useHasDraft } from "@/lib/draft";
import { requestRecordFlowReset } from "@/lib/recordFlowReset";

// 「記録する」(`/`)は真ん中(3番目)。primary を付けると、core の BottomNav が丸いボタンにする。
// 4番目は連絡メモ(/memo)。「試したこと」(/rules)はタブから外し、設定のカードから開く(#554。開いている間は「設定」のタブを選んだ表示)。
const items = [
  { href: "/timeline", label: "これまで", icon: "📅" },
  { href: "/stats", label: "傾向", icon: "📊" },
  { href: "/", label: "記録する", icon: "📝", primary: true },
  { href: "/memo", label: "連絡メモ", icon: "✉️" },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates", "/rules"] },
] as const;

// 表示は core の BottomNav。メニューの項目と、入力途中の記録・記録フローのリセットはアプリ側のものを渡す。
export function BottomNav() {
  const hasDraft = useHasDraft();
  return <BottomNavView items={items} hasDraft={hasDraft} onHomeReselect={requestRecordFlowReset} />;
}
