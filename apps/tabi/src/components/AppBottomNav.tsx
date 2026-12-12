"use client";

import { usePathname } from "next/navigation";
import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(docs/SPEC.md §5)。時間軸で並べ、左が過去、右が未来(ノートシリーズ共通)。
// スタンプ帳 / 行った(最初に開く)/ 記録(真ん中の丸いボタン)/ 行きたい / 設定(時間軸の外)。
const items = [
  { href: "/book", label: "スタンプ帳", icon: "📒" },
  { href: "/", label: "行った", icon: "📚" },
  { href: "/record", label: "記録", icon: "➕", primary: true },
  { href: "/want", label: "行きたい", icon: "🚩" },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
] as const;

function noop() {}

export function AppBottomNav() {
  // 記録と場所の画面は、下のバーに「もどる」などを置くので、タブは隠す(SPEC §5)。
  const pathname = usePathname();
  if (pathname.startsWith("/record") || pathname.startsWith("/place/")) return null;
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
