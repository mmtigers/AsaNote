"use client";

import { useState } from "react";
import { CountryChips } from "@/components/CountryChips";
import { OriginMap } from "@/components/OriginMap";
import { AREAS, JAPAN, areaIndexOfPref, countryName, flag, originText, prefName, regionsOf } from "@/lib/origins";
import { NO_ORIGIN, type Origin } from "@/lib/types";
import type { Kind } from "@/lib/kinds";

const NONE = new Map<string, number>();

// 産地の入力(docs/SPEC.md §4.1)。国を選ぶと、その国の地図が出る。産地は地図をタップして選ぶ(任意)。
// 日本酒は国を選ばず、日本の地方→県で選ぶ。
export function OriginPicker({ kind, origin, onChange }: { kind: Kind; origin: Origin; onChange: (origin: Origin) => void }) {
  // 県が入っていれば(直すとき・有名なお酒から来たとき)、その地方を開いておく。
  const [area, setArea] = useState<number | null>(() => {
    const i = areaIndexOfPref(origin.pref);
    return i >= 0 ? i : null;
  });
  const country = origin.country;
  const sakeOnly = kind === "sake";
  const chosen = originText(origin);
  const pickPref = (id: string) => onChange({ country: JAPAN, pref: origin.pref === id ? null : id, region: null });
  const clear = () => onChange(sakeOnly ? { country: JAPAN, pref: null, region: null } : NO_ORIGIN);

  return (
    <section className="flex flex-col gap-2">
      <p className="text-sm font-bold">産地 <span className="text-xs font-normal text-[var(--sub)]">任意</span></p>
      {!sakeOnly && <CountryChips value={country} onPick={(id) => { setArea(null); onChange({ country: id, pref: null, region: null }); }} />}

      {country === JAPAN && (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="地方">
            <button type="button" aria-pressed={area === null} onClick={() => setArea(null)} className={`min-h-11 rounded-full border px-3 text-xs ${area === null ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}>全国</button>
            {AREAS.map((a, i) => (
              <button key={a.name} type="button" aria-pressed={area === i} onClick={() => setArea(i)} className={`min-h-11 rounded-full border px-3 text-xs ${area === i ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}>{a.name}</button>
            ))}
          </div>
          <OriginMap
            country={JAPAN}
            area={area}
            prefCounts={NONE}
            regionCounts={NONE}
            selectedPref={origin.pref}
            selectedRegion={null}
            onPref={pickPref}
          />
          {/* 県名のボタン(#602)。小さな県も押しまちがえずに選べる。地図の県と同じ動き。 */}
          {area === null ? (
            <p className="text-[13px] text-[var(--sub)]">地方を選ぶと、県名からも選べます。</p>
          ) : (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${AREAS[area]?.name ?? ""}の県`}>
              {(AREAS[area]?.prefs ?? []).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={origin.pref === id}
                  onClick={() => pickPref(id)}
                  className={`min-h-11 rounded-[10px] border px-3 text-[13px] ${origin.pref === id ? "border-[var(--ink)] bg-[var(--accent-soft)] font-bold" : "border-[var(--line)] bg-[var(--surface)]"}`}
                >
                  {origin.pref === id && <span aria-hidden>✓ </span>}
                  {prefName(id)}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {country && country !== JAPAN && regionsOf(country).length > 0 && (
        <OriginMap
          country={country}
          area={null}
          prefCounts={NONE}
          regionCounts={NONE}
          selectedPref={null}
          selectedRegion={origin.region}
          onRegion={(name) => onChange({ country, pref: null, region: origin.region === name ? null : name })}
        />
      )}

      {country && country !== JAPAN && regionsOf(country).length === 0 && (
        <p className="text-xs text-[var(--sub)]">{countryName(country)}は、国だけ残します。</p>
      )}

      {country && (
        <p className="text-[13px]">
          📍 {flag(country)} {chosen || countryName(country)}{" "}
          {(!sakeOnly || origin.pref) && (
            <button type="button" onClick={clear} className="text-[var(--sub)] underline">はずす</button>
          )}
        </p>
      )}
    </section>
  );
}
