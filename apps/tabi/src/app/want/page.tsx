"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { JapanMap } from "@/components/JapanMap";
import { AddWantSheet } from "@/components/AddWantSheet";
import { placeLabel } from "@/components/PlaceRow";
import { Screen } from "@/components/Screen";
import { Toast } from "@/components/Toast";
import { wantedPlaces } from "@/lib/places";
import { useTabi } from "@/lib/TabiProvider";

// 行きたい(docs/SPEC.md §5.4): 旗を立てた日本地図と、足した日の新しい順の一覧。家族みんなで見られる。
export default function WantPage() {
  const { places, me, nameOf } = useTabi();
  const wants = useMemo(() => wantedPlaces(places), [places]);
  const prefs = [...new Set(wants.filter((p) => p.country === "JP" && p.pref).map((p) => p.pref as string))];
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <Screen notice>
      <button type="button" onClick={() => setAdding(true)} className="h-12 rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]">＋ 行きたい場所を足す</button>
      <section aria-label="行きたい場所の地図" className="flex flex-col gap-2">
        <p className="text-sm font-bold">行きたい {wants.length}か所</p>
        <JapanMap mode="want" wanted={prefs} />
      </section>
      <section aria-label="行きたい場所">
        {wants.length === 0 && <p className="py-6 text-center text-sm text-[var(--sub)]">まだ旗がありません。行ってみたい場所を足してみましょう。</p>}
        {wants.map((p) => (
          <div key={p.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-b-0">
            <span aria-hidden="true" className="text-2xl">🚩</span>
            <Link href={`/place/${p.id}`} className="min-w-0 flex-1">
              <span className="block truncate font-bold">{p.name}</span>
              <span className="block truncate text-[13px] text-[var(--sub)]">
                {p.createdBy !== me && <span className="mr-1 rounded-[6px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-text)]">{nameOf(p.createdBy)}が追加</span>}
                {placeLabel(p)}
              </span>
              {p.wantNote && <span className="block truncate text-[13px]">{p.wantNote}</span>}
            </Link>
            <Link href={`/record?from=${p.id}`} className="flex-none rounded-[10px] border border-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--accent-text)]">✓ 行った</Link>
          </div>
        ))}
        <p className="pt-3 text-center text-[12px] text-[var(--sub)]">行きたい場所は、家族みんなで見られます。</p>
      </section>
      {adding && (
        <AddWantSheet
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setToast("旗を立てました");
            setTimeout(() => setToast(null), 2500);
          }}
        />
      )}
      <Toast message={toast} />
    </Screen>
  );
}
