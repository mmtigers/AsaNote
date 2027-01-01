"use client";

import type { MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { BottomNav as BottomNavView } from "@note/core/platform/components/BottomNav";
import { useHasDraft } from "@/lib/draft";
import { requestRecordFlowReset } from "@/lib/recordFlowReset";

// 「ホーム」(`/`。カレンダーの日付をタップして記録する画面)は真ん中(3番目)。primary を付けると、core の BottomNav が丸いボタンにする。
// 4番目は連絡メモ(/memo)。「試したこと」(/rules)はタブから外し、設定のカードから開く(#554。開いている間は「設定」のタブを選んだ表示)。
const items = [
  { href: "/timeline", label: "これまで", icon: "📅" },
  { href: "/stats", label: "傾向", icon: "📊" },
  { href: "/", label: "ホーム", icon: "🏠", primary: true },
  { href: "/memo", label: "連絡メモ", icon: "✉️" },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates", "/rules"] },
] as const;

const noop = () => {};

// 表示は core の BottomNav。メニューの項目と、入力途中の記録はアプリ側のものを渡す。
//
// 記録フォームの途中で「ホーム」を押したら、フォーム側(page.tsx)が履歴を1つ戻してカレンダーへ戻す。
// リンクの移動も同時に走ると、どちらが先かで戻れないことがある(/?date=… で開いたとき)ので、フォーム側が受け持ったら
// リンクの移動は止める。Link より先に決めるため、キャプチャで受ける(core の onHomeReselect は、移動を止められない)。
export function BottomNav() {
  const hasDraft = useHasDraft();
  const pathname = usePathname();

  function handleClickCapture(e: MouseEvent) {
    if (pathname !== "/" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest("a");
    if (link?.getAttribute("href") === "/" && requestRecordFlowReset()) e.preventDefault();
  }

  return (
    <div onClickCapture={handleClickCapture}>
      <BottomNavView items={items} hasDraft={hasDraft} onHomeReselect={noop} />
    </div>
  );
}
