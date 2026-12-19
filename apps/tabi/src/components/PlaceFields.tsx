"use client";

import { useMemo, useState } from "react";
import { REGIONS, prefFullName, prefName, regionIndexOfPref } from "@note/core/map/japan";
import { CityMap } from "@/components/CityMap";
import { HeatLegend, JapanMap } from "@/components/JapanMap";
import { COUNTRIES, flag } from "@/lib/countries";
import { cityCounts, prefCounts } from "@/lib/stats";
import { useTabi } from "@/lib/TabiProvider";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";

const chipCls = (on: boolean) =>
  `flex-none rounded-[10px] border px-3 py-1.5 text-sm font-bold ${on ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"}`;
const smallBtn = "rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm font-bold text-[var(--ink)]";

/**
 * 国・都道府県・市区町村の入力(docs/SPEC.md §5.3 の2)。国内は日本地図で県を選び、市区町村の地図で市区町村を選ぶ。
 * 都道府県は、地図の上の「都道府県」のプルダウン(地方ごとに区切る)からも選べる。地図・検索で選んだ県もプルダウンに出る(#614)。
 * heat を付けると、行った回数の色が付く(「行きたい」を足すシートでは付けない)。海外は国のリストから選ぶ。
 */
export function PlaceFields({
  country,
  pref,
  city,
  onChange,
  disabled = false,
  heat = false,
}: {
  country: string;
  pref: string | null;
  city: string | null;
  onChange: (next: { country: string; pref: string | null; city: string | null }) => void;
  disabled?: boolean;
  heat?: boolean;
}) {
  const { places } = useTabi();
  // null のときは、県が決まっていれば「選んだ内容」、決まっていなければ県の地図を出す
  const [editing, setEditing] = useState<"pref" | "city" | null>(null);
  const [region, setRegion] = useState<number | null>(null);
  const mode = editing ?? (pref ? null : "pref");
  const counts = useMemo(() => (heat ? prefCounts(places) : {}), [heat, places]);
  const cities = useMemo(() => (heat && pref ? cityCounts(places, pref) : {}), [heat, places, pref]);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        国
        <select
          className={field}
          value={country}
          disabled={disabled}
          onChange={(e) => {
            onChange({ country: e.target.value, pref: e.target.value === "JP" ? pref : null, city: e.target.value === "JP" ? city : null });
            setEditing(null);
          }}
        >
          <option value="JP">🇯🇵 日本</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>
          ))}
        </select>
      </label>
      {country === "JP" && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
            都道府県
            <select
              className={field}
              value={pref ?? ""}
              disabled={disabled}
              onChange={(e) => {
                const next = e.target.value || null;
                onChange({ country, pref: next, city: null });
                // 地図で県を押したときと同じく、市区町村の地図へ進む(地図もその地方を拡大しておく)
                setEditing(next ? "city" : "pref");
                if (next) setRegion(regionIndexOfPref(next));
              }}
            >
              <option value="">選んでください</option>
              {REGIONS.map((r) => (
                <optgroup key={r.name} label={r.name}>
                  {r.prefs.map((id) => (
                    <option key={id} value={id}>{prefFullName(id)}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {mode === null && pref && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
              <p className="min-w-0 truncate text-[15px] font-bold">
                📍 {prefName(pref)}{city ? `・${city}` : ""}
              </p>
              {!disabled && (
                <button type="button" className={smallBtn} onClick={() => setEditing("pref")}>
                  えらびなおす
                </button>
              )}
            </div>
          )}
          {mode === "pref" && !disabled && (
            <>
              <p className="text-[13px] text-[var(--sub)]">地図の県をタップするか、上の「都道府県」から選びます</p>
              <div role="group" aria-label="地方" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={region === null} className={chipCls(region === null)} onClick={() => setRegion(null)}>
                  全国
                </button>
                {REGIONS.map((r, i) => (
                  <button key={r.name} type="button" aria-pressed={region === i} className={chipCls(region === i)} onClick={() => setRegion(region === i ? null : i)}>
                    {r.name}
                  </button>
                ))}
              </div>
              <JapanMap
                counts={counts}
                mode={heat ? "heat" : "plain"}
                region={region}
                selected={pref}
                onPick={(id) => {
                  onChange({ country, pref: id, city: null });
                  setEditing("city");
                }}
              />
              {heat && <HeatLegend />}
              {pref && (
                <button type="button" className={smallBtn} onClick={() => setEditing(null)}>
                  今の選択のままにする
                </button>
              )}
            </>
          )}
          {mode === "city" && pref && !disabled && (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold">{prefName(pref)} の市区町村</p>
                <button type="button" className={smallBtn} onClick={() => setEditing("pref")}>
                  ← 県を選びなおす
                </button>
              </div>
              <CityMap
                pref={pref}
                counts={cities}
                showCounts={heat}
                selected={city}
                onPick={(name) => {
                  onChange({ country, pref, city: name });
                  setEditing(null);
                }}
              />
              <button
                type="button"
                className={smallBtn}
                onClick={() => {
                  onChange({ country, pref, city: null });
                  setEditing(null);
                }}
              >
                市区町村は選ばない
              </button>
              <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
                地図にないときは、名前で入れる
                <input
                  className={field}
                  value={city ?? ""}
                  maxLength={40}
                  placeholder="例: 姫路市"
                  onChange={(e) => onChange({ country, pref, city: e.target.value || null })}
                />
              </label>
            </>
          )}
        </div>
      )}
    </div>
  );
}
