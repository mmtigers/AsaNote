"use client";

import { useState } from "react";
import { PlaceFields } from "@/components/PlaceFields";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Sheet } from "@/components/Sheet";
import { useTabi } from "@/lib/TabiProvider";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";
const empty = { name: "", gPlaceId: null as string | null, country: "JP", pref: null as string | null, city: null as string | null, note: "" };

/** 行きたい場所を足すシート(docs/SPEC.md §5.4)。「行きたい」タブと、下の「記録」から開く。足せたら onAdded を呼ぶ。 */
export function AddWantSheet({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const { addWant, error } = useTabi();
  const [f, setF] = useState(empty);

  const submit = async () => {
    if (await addWant(f)) {
      setF(empty);
      onAdded();
    }
  };

  return (
    <Sheet title="行きたい場所を足す" onClose={onClose}>
      <h2 className="hand mb-3 text-[21px]">行きたい場所を足す</h2>
      <div className="flex flex-col gap-3">
        {error && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}
        {/* 記録と同じく、名前の欄は1つ。打つと地図サービスの候補が下に出る(#616) */}
        <PlaceSearch
          value={f.name}
          placeholder="例: 姫路城"
          onChange={(name) => setF({ ...f, name, gPlaceId: null })}
          onPick={(g) => setF({ ...f, gPlaceId: g.placeId, name: g.name, country: g.country, pref: g.pref, city: g.city })}
        />
        <PlaceFields country={f.country} pref={f.pref} city={f.city} onChange={(n) => setF({ ...f, ...n })} />
        <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
          <span>行きたい理由 <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]">任意</small></span>
          <input className={field} value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </label>
        <button type="button" onClick={() => void submit()} className="h-12 rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]">旗を立てる</button>
      </div>
    </Sheet>
  );
}
