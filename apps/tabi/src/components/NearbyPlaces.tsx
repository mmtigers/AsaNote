"use client";

import { useState } from "react";
import type { PickedPlace } from "@note/core/map/googlePlaces";
import { findRegisteredPlace } from "@/lib/places";
import { postPlaces, type SearchFailure } from "@/lib/placesClient";
import type { Place } from "@/lib/types";

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "found"; places: PickedPlace[] }
  | { kind: "failed"; reason: SearchFailure | "denied" | "position" };

const MESSAGES: Record<SearchFailure | "denied" | "position", string> = {
  denied: "位置情報の利用が許可されていません。端末やブラウザの設定で許可すると使えます。",
  position: "現在地を取得できませんでした。電波の届く場所で、もう一度お試しください。",
  busy: "検索が混み合っています。少し時間をおいて、もう一度お試しください。",
  offline: "通信できないため、検索できません。",
  signedOut: "ログインが切れたため、検索できません。ログインし直すと使えます。",
  unavailable: "いまは検索が使えません。",
};

/** 現在地。許可されていなければ "denied"、ほかの理由で取れなければ "position"。 */
function currentPosition(): Promise<GeolocationCoordinates | "denied" | "position"> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve("position");
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? "denied" : "position"),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

/**
 * 「現在地から探す」(docs/SPEC.md §5.3・§9.3)。押したときだけ現在地を取り、1km以内の場所を近い順に出す。
 * 登録済み(行った・行きたい)の場所は印を付けて上に出し、選ぶと onPickKnown で、その場所への記録にする。
 */
export function NearbyPlaces({ places, onPick, onPickKnown }: { places: Place[]; onPick: (place: PickedPlace) => void; onPickKnown: (place: Place) => void }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  const search = async () => {
    setState({ kind: "busy" });
    const position = await currentPosition();
    if (typeof position === "string") return setState({ kind: "failed", reason: position });
    const res = await postPlaces<{ places: PickedPlace[] }>("/api/places/nearby", { latitude: position.latitude, longitude: position.longitude });
    setState(res.ok ? { kind: "found", places: res.body.places ?? [] } : { kind: "failed", reason: res.reason });
  };

  const rows = state.kind === "found" ? state.places.map((place) => ({ place, known: findRegisteredPlace(places, { ...place, gPlaceId: place.placeId }) })) : [];
  // 登録済みを上へ(それぞれの中は近い順のまま)。
  rows.sort((a, b) => Number(!a.known) - Number(!b.known));

  const message =
    state.kind === "busy"
      ? "現在地の近くをさがしています…"
      : state.kind === "failed"
        ? `${MESSAGES[state.reason]}名前を入力して進めることもできます。`
        : state.kind === "found" && rows.length === 0
          ? "現在地の近く(1km以内)に、候補が見つかりませんでした。名前を入力して進めてください。"
          : "";

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className="min-h-11 rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-3 text-sm font-bold text-[var(--accent-text)] disabled:opacity-60"
        disabled={state.kind === "busy"}
        onClick={() => void search()}
      >
        <span aria-hidden="true">📍 </span>現在地から探す
      </button>
      <p role="status" className="text-[12px] text-[var(--sub)] empty:hidden">
        {message}
      </p>
      {rows.length > 0 && (
        <>
          <ul aria-label="現在地の近くの候補" className="overflow-hidden rounded-xl border border-[var(--line)]">
            {rows.map(({ place, known }) => (
              <li key={place.placeId}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left last:border-b-0"
                  onClick={() => {
                    setState({ kind: "idle" });
                    if (known) onPickKnown(known);
                    else onPick(place);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block font-bold">{place.name}</span>
                    {place.city && <span className="block text-[12px] text-[var(--sub)]">{place.city}</span>}
                  </span>
                  {known && <span className="flex-none text-[12px] text-[var(--accent-text)]">{known.wanted ? "🚩 行きたい" : "登録済み"}</span>}
                </button>
              </li>
            ))}
          </ul>
          {/* Google の表示のきまり: 候補のそばに出し、訳さない・消さない・隠さない */}
          <p className="text-right text-[12px] text-[var(--sub)]" translate="no">Google Maps</p>
        </>
      )}
    </div>
  );
}
