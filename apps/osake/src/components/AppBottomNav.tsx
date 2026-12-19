"use client";

import { usePathname } from "next/navigation";
import { BottomNav } from "@note/core/platform/components/BottomNav";

// 下のタブ(docs/SPEC.md §5)。時間軸で並べ、左が過去、右が未来(ノートシリーズ共通)。
// これまで(過去)/ 好み(ホーム)/ きろくする(真ん中の丸いボタン)/ 飲みたい(未来)/ 設定(時間軸の外)。
// 表示は core の BottomNav。バーカウンターの見た目は globals.css。
// お酒の詳細(/drink/[id])は「これまで」の中、更新履歴(/updates)は「設定」の中として扱う(#535。いまは詳細ではタブを隠している)。
const items = [
  { href: "/log", label: "これまで", icon: "📖", matchPrefix: true, alsoActive: ["/drink"] },
  { href: "/", label: "好み", icon: "🗺️" },
  { href: "/record", label: "きろくする", icon: "🍷", primary: true },
  { href: "/think", label: "飲みたい", icon: "🤔", matchPrefix: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

export function AppBottomNav() {
  // 記録のシートは、下のバーに「もどる」「保存する」を置くので、タブは隠す(SPEC §5)。
  const pathname = usePathname();
  if (pathname.startsWith("/record") || pathname.startsWith("/drink/")) return null;
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
