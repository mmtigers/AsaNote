"use client";

import { useEffect, useRef, useState } from "react";
import type { PickedPlace, PlaceSuggestion } from "@note/core/map/googlePlaces";
import { getSupabaseClient } from "@note/core/platform/supabase/client";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";
const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

async function accessToken(): Promise<string | null> {
  const { data } = await getSupabaseClient().auth.getSession();
  return data.session?.access_token ?? null;
}

async function post<T>(path: string, body: unknown): Promise<T | null> {
  try {
    const token = await accessToken();
    if (!token) return null;
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/**
 * 場所の検索(Google の Places API。docs/SPEC.md §9.3)。名前を入れると候補が出て、選ぶと名前・都道府県・市区町村が入る。
 * 使えないとき(キーが無い・上限・通信できない)は、何も出さない。下の入力欄で、そのまま手で入れられる。
 * 候補の入力ひとまとまりごとに、同じセッションの印を送る(料金のため)。選んだら、次の入力から新しい印にする。
 */
export function PlaceSearch({ onPick, disabled = false }: { onPick: (place: PickedPlace) => void; disabled?: boolean }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const session = useRef(crypto.randomUUID());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const search = (text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    const mine = ++seq.current;
    if (text.trim().length < MIN_CHARS) {
      setItems([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    timer.current = setTimeout(async () => {
      const res = await post<{ suggestions: PlaceSuggestion[] }>("/api/places/autocomplete", { input: text.trim(), sessionToken: session.current });
      if (mine !== seq.current) return; // 古い返事は捨てる
      setBusy(false);
      setFailed(res === null);
      setItems(res?.suggestions ?? []);
    }, DEBOUNCE_MS);
  };

  const pick = async (s: PlaceSuggestion) => {
    const mine = ++seq.current;
    setBusy(true);
    const res = await post<{ place: PickedPlace }>("/api/places/details", { placeId: s.placeId, sessionToken: session.current });
    if (mine !== seq.current) return;
    setBusy(false);
    if (!res) {
      setFailed(true);
      return;
    }
    session.current = crypto.randomUUID();
    setQuery("");
    setItems([]);
    onPick(res.place);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        場所をさがす
        <input
          className={field}
          type="search"
          value={query}
          disabled={disabled}
          maxLength={100}
          placeholder="施設の名前で検索(例: 姫路城)"
          autoComplete="off"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {busy && <p className="text-[12px] text-[var(--sub)]">さがしています…</p>}
      {failed && !busy && items.length === 0 && <p className="text-[12px] text-[var(--sub)]">検索が使えません。下に名前と都道府県を入れてください。</p>}
      {items.length > 0 && (
        <>
          <ul aria-label="検索の候補" className="overflow-hidden rounded-xl border border-[var(--line)]">
            {items.map((s) => (
              <li key={s.placeId}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left last:border-b-0"
                  onClick={() => void pick(s)}
                >
                  <span className="font-bold">{s.name}</span>
                  {s.detail && <span className="text-[12px] text-[var(--sub)]">{s.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
          {/* Google の表示のきまり: 候補のそばに出し、消さない・隠さない */}
          <p className="text-right text-[12px] text-[var(--sub)]">Google Maps</p>
        </>
      )}
    </div>
  );
}
