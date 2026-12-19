"use client";

import { useRef, useState } from "react";
import { PRESETS } from "@/lib/presets";
import type { useIe } from "@/lib/useIe";

type Ie = ReturnType<typeof useIe>;

// 項目がまだ1つも無いときの案内。最初の5項目を、押したときだけ入れる(docs/SPEC.md §5)。
// 入れ終わるまでは押せない(二度押しで5項目が二重にならないように。#596)。失敗したら押せる状態に戻す。
export function PresetPrompt({ ie }: { ie: Ie }) {
  const [busy, setBusy] = useState(false);
  // 再描画を待たずに続けて押されたときも、1回だけにする。
  const running = useRef(false);
  async function create() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await ie.actions.createPresets(PRESETS);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
      <p className="text-sm leading-relaxed">まだ「毎年のこと」がありません。よくある5つを入れて、始めてみますか？</p>
      <ul className="hand flex flex-wrap gap-x-4 gap-y-1 text-base">
        {PRESETS.map((p) => (
          <li key={p.title}>
            <span className="text-[var(--accent-text)]">{p.month}月</span> {p.title}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={() => void create()}
        className="rounded-full bg-[var(--accent-strong)] py-3 text-center text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
      >
        {busy ? "入れています..." : "この5つを入れる"}
      </button>
      <p className="text-xs leading-relaxed text-[var(--sub)]">入れたあとも、自由に直したり消したりできます。自分の「毎年のこと」は、「毎年のこと」タブから足せます。</p>
    </section>
  );
}
