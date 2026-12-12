"use client";

import { PREF_NAMES, REGIONS } from "@note/core/map/japan";
import { COUNTRIES, flag } from "@/lib/countries";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";

/** 国・都道府県・市区町村の入力(docs/SPEC.md §5.3 の2)。日本のときだけ都道府県を選ぶ。 */
export function PlaceFields({
  country,
  pref,
  city,
  onChange,
  disabled = false,
}: {
  country: string;
  pref: string | null;
  city: string | null;
  onChange: (next: { country: string; pref: string | null; city: string | null }) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        国
        <select
          className={field}
          value={country}
          disabled={disabled}
          onChange={(e) => onChange({ country: e.target.value, pref: e.target.value === "JP" ? pref : null, city: e.target.value === "JP" ? city : null })}
        >
          <option value="JP">🇯🇵 日本</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>
          ))}
        </select>
      </label>
      {country === "JP" && (
        <>
          <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
            都道府県
            <select className={field} value={pref ?? ""} disabled={disabled} onChange={(e) => onChange({ country, pref: e.target.value || null, city: null })}>
              <option value="">選んでください</option>
              {REGIONS.map((r) => (
                <optgroup key={r.name} label={r.name}>
                  {r.prefs.map((id) => (
                    <option key={id} value={id}>{PREF_NAMES[Number(id) - 1]}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
            <span>市区町村 <small className="rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px]">任意</small></span>
            <input className={field} value={city ?? ""} maxLength={40} disabled={disabled} placeholder="例: 姫路市" onChange={(e) => onChange({ country, pref, city: e.target.value || null })} />
          </label>
        </>
      )}
    </div>
  );
}
