"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { BottomNav } from "@note/core/platform/components/BottomNav";
import { AddWantSheet } from "@/components/AddWantSheet";
import { Sheet } from "@/components/Sheet";
import { Toast } from "@/components/Toast";

function noop() {}

// 下のタブ(docs/SPEC.md §5)。時間軸で並べ、左が過去、右が未来(ノートシリーズ共通)。
// スタンプ帳 / 行った(最初に開く)/ 記録(真ん中の丸いボタン。押すと「行った」「行きたい」を選ぶ)/ 行きたい / 設定(時間軸の外)。
export function AppBottomNav() {
  const pathname = usePathname();
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // 「記録」は、画面を移動せず選択肢のシートを出す(共通の BottomNav は、押すと href へ移動するので、押した所をここで受ける)。
  const interceptRecord = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest("a");
    if (a?.getAttribute("href") !== "/record") return;
    e.preventDefault();
    e.stopPropagation();
    setChoosing(true);
  };

  const items = [
    { href: "/book", label: "スタンプ帳", icon: "📒" },
    { href: "/", label: "行った", icon: "📚" },
    { href: "/record", label: "記録", icon: "➕", primary: true },
    { href: "/want", label: "行きたい", icon: "🚩" },
    { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
  ] as const;

  // 記録と場所の画面は、下のバーに「もどる」などを置くので、タブは隠す(SPEC §5)。
  const hidden = pathname.startsWith("/record") || pathname.startsWith("/place/");
  return (
    <>
      {!hidden && (
        <div onClickCapture={interceptRecord}>
          <BottomNav items={items} hasDraft={false} onHomeReselect={noop} />
        </div>
      )}
      {choosing && (
        <Sheet title="記録する" onClose={() => setChoosing(false)}>
          <h2 className="hand mb-3 text-[21px]">どちらを記録しますか?</h2>
          <div className="flex flex-col gap-3">
            <Link
              href="/record"
              onClick={() => setChoosing(false)}
              className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-[var(--accent-strong)] text-lg font-bold text-[var(--accent-ink)]"
            >
              <span aria-hidden="true">✓</span> 行った
            </Link>
            <button
              type="button"
              onClick={() => { setChoosing(false); setAdding(true); }}
              className="flex h-16 items-center justify-center gap-2 rounded-2xl border-2 border-[var(--accent)] bg-[var(--surface)] text-lg font-bold text-[var(--accent-text)]"
            >
              <span aria-hidden="true">🚩</span> 行きたい
            </button>
          </div>
        </Sheet>
      )}
      {adding && (
        <AddWantSheet
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setToast("旗を立てました");
            timer.current = setTimeout(() => setToast(null), 2500);
          }}
        />
      )}
      <Toast message={toast} />
    </>
  );
}
