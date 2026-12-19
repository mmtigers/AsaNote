"use client";

import { usePathname } from "next/navigation";
import { BottomNav } from "@note/core/platform/components/BottomNav";
import { useOffline } from "@/lib/offlineState";

// 下のタブ(SPEC §6.2)。「足す」は真ん中の丸いボタン(ほかのノートの「記録する」「収蔵する」と同じ)。表示は core の BottomNav。
// 入力途中の下書きは「足す」の画面の中で知らせる(core の印はホームのタブに付く形なので、ゆめノートでは出さない)。
const items = [
  { href: "/", label: "ゆめ", icon: "🎈", alsoActive: ["/item"] },
  { href: "/add", label: "足す", icon: "＋", primary: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
] as const;

function noop() {}

// 通信できず控えを出しているあいだは、書き込む画面の入口(「足す」)を押せなくする(SPEC §11 Y59)。
// 薄く出したまま押せるようにして、押すと理由をトーストで知らせる(#531。読み上げでも理由を読む)。
export const OFFLINE_ADD_REASON = "通信できないあいだは足せません";
const offlineItems = items.map((item) => (item.href === "/add" ? { ...item, disabledReason: OFFLINE_ADD_REASON } : item));

export function AppBottomNav() {
  const offline = useOffline();
  // 足す・直す・叶った画面は、下のバーに「もどる」と保存のボタンを置くので、タブは隠す(BackBar。#584)。
  const pathname = usePathname();
  if (pathname.startsWith("/add") || pathname.startsWith("/edit") || pathname.startsWith("/fulfill")) return null;
  return <BottomNav items={offline ? offlineItems : items} hasDraft={false} onHomeReselect={noop} />;
}
