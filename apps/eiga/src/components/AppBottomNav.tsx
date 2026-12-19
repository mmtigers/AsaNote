"use client";

import { BottomNav } from "@note/core/platform/components/BottomNav";
import { useUi } from "@/lib/UiProvider";

// 下のタブ(docs/SPEC.md §5)。時間軸で並べ、左が過去、右が未来(ノートシリーズ共通)。
// ランキング・観た(過去)/ きょう(ホーム・真ん中の丸いボタン)/ 観たい(未来)/ 設定(時間軸の外)。
// 表示は core の BottomNav。深紅の幕の見た目は globals.css。
const items = [
  { href: "/rank", label: "ランキング", icon: "🏆", matchPrefix: true },
  { href: "/watched", label: "観た", icon: "🎫", matchPrefix: true },
  { href: "/", label: "きょう", icon: "🎬", primary: true },
  { href: "/wants", label: "観たい", icon: "🎟", matchPrefix: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

// 全画面(映画・観た記録の入力・観た記録)とシート(どっちがよかった?・おまかせ)を開いている間は、下のタブを描かない(#604)。
// 下のタブは z-40 で、全画面の下のバー(もどる・記録する)やシートの下端のボタンより手前に重なるため。
// タブを押してページだけが変わり、全画面が開いたまま残ることも、これで起きない(たびノート・お酒ノートと同じ考え方)。
export function AppBottomNav() {
  const { overlay } = useUi();
  if (overlay) return null;
  return <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />;
}
