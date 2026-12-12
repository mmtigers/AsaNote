"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { JapanMap } from "@/components/JapanMap";
import { PlaceFields } from "@/components/PlaceFields";
import { PlaceSearch } from "@/components/PlaceSearch";
import { placeLabel } from "@/components/PlaceRow";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { Toast } from "@/components/Toast";
import { wantedPlaces } from "@/lib/places";
import { useTabi } from "@/lib/TabiProvider";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";

// 行きたい(docs/SPEC.md §5.4): 旗を立てた日本地図と、足した日の新しい順の一覧。家族みんなで見られる。
export default function WantPage() {
  const { places, me, nameOf, addWant, error } = useTabi();
  const wants = useMemo(() => wantedPlaces(places), [places]);
  const prefs = [...new Set(wants.filter((p) => p.country === "JP" && p.pref).map((p) => p.pref as string))];
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", gPlaceId: null as string | null, country: "JP", pref: null as string | null, city: null as string | null, note: "" });
  const [toast, setToast] = useState<string | null>(null);

  const submit = async () => {
    if (await addWant(f)) {
      setAdding(false);
      setF({ name: "", gPlaceId: null, country: "JP", pref: null, city: null, note: "" });
      setToast("旗を立てました");
      setTimeout(() => setToast(null), 2500);
    }
  };

  return (
    <Screen notice>
      <button type="button" onClick={() => setAdding(true)} className="h-12 rounded-xl bg-[var(--accent)] font-bold text-[var(--accent-ink)]">＋ 行きたい場所を足す</button>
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
                {p.createdBy !== me && <span className="mr-1 rounded-[6px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">{nameOf(p.createdBy)}が追加</span>}
                {placeLabel(p)}
              </span>
              {p.wantNote && <span className="block truncate text-[13px]">{p.wantNote}</span>}
            </Link>
            <Link href={`/record?from=${p.id}`} className="flex-none rounded-[10px] border border-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--accent)]">✓ 行った</Link>
          </div>
        ))}
        <p className="pt-3 text-center text-[12px] text-[var(--sub)]">行きたい場所は、家族みんなで見られます。</p>
      </section>
      {adding && (
        <Sheet title="行きたい場所を足す" onClose={() => setAdding(false)}>
          <h2 className="hand mb-3 text-[21px]">行きたい場所を足す</h2>
          <div className="flex flex-col gap-3">
            {error && <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-3 py-2 text-sm text-[var(--holiday)]">{error}</p>}
            <PlaceSearch onPick={(g) => setF({ ...f, gPlaceId: g.placeId, name: g.name, country: g.country, pref: g.pref, city: g.city })} />
            <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
              場所の名前
              <input className={field} value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value, gPlaceId: null })} />
            </label>
            <PlaceFields country={f.country} pref={f.pref} city={f.city} onChange={(n) => setF({ ...f, ...n })} />
            <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
              <span>行きたい理由 <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px]">任意</small></span>
              <input className={field} value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </label>
            <button type="button" onClick={() => void submit()} className="h-12 rounded-xl bg-[var(--accent)] font-bold text-[var(--accent-ink)]">旗を立てる</button>
          </div>
        </Sheet>
      )}
      <Toast message={toast} />
    </Screen>
  );
}
