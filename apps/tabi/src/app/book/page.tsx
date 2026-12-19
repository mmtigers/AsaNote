"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useToast } from "@note/core/platform/components/Toast";
import { PREF_IDS, PREF_NAMES, REGIONS, prefName } from "@note/core/map/japan";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { PrefArt } from "@/components/PrefArt";
import { EmptyStamp, Stamp } from "@/components/Stamp";
import { computeBadges, regionProgress } from "@/lib/badges";
import { COLLECTIONS, collectionProgress, itemsByPref, itemsByRegion, matchItem } from "@/lib/collections";
import { countryName, flag } from "@/lib/countries";
import { representative } from "@/lib/stamps";
import { firstTimePrefsInYear, totals, yearList, yearSummary } from "@/lib/stats";
import { visitedPlaces } from "@/lib/places";
import { useTabi } from "@/lib/TabiProvider";
import type { Place } from "@/lib/types";

type Book = "pref" | "collection" | "year";

const bar = (pct: number) => (
  <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden="true">
    <i className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.round(pct)}%` }} />
  </div>
);

const chipCls = (on: boolean, done = false) =>
  `flex-none rounded-[10px] border px-3 py-2 text-sm font-bold ${on ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : done ? "border-[var(--amber)] bg-[var(--amber-soft)]" : "border-[var(--line)] bg-[var(--surface)]"}`;

// スタンプ帳(1番目のタブ。docs/SPEC.md §5.6): 行く前から枠が並んでいて、行くと埋まる帳面。
export default function BookPage() {
  const { places, me } = useTabi();
  const toast = useToast();
  const [book, setBook] = useState<Book>("pref");
  const [page, setPage] = useState(0);
  const [colSel, setColSel] = useState(0);
  const [colReg, setColReg] = useState(0);
  const [year, setYear] = useState<number | null>(null);
  const [list, setList] = useState<{ title: string; places: Place[] } | null>(null);

  const visited = useMemo(() => visitedPlaces(places), [places]);
  const t = totals(places);
  const badges = useMemo(() => (me ? computeBadges(places, me) : []), [places, me]);
  const earned = badges.filter((b) => b.earned).length;
  const [showBadges, setShowBadges] = useState(false);
  const regs = regionProgress(places);
  const abroadIdx = REGIONS.length;

  const byPref = (id: string) => visited.filter((p) => p.country === "JP" && p.pref === id);

  const prefSlot = (id: string) => {
    const ps = byPref(id);
    const rep = representative(ps);
    const name = PREF_NAMES[Number(id) - 1] ?? id;
    return (
      <button key={id} type="button" disabled={!rep} onClick={() => setList({ title: name, places: ps })} className="flex flex-col items-center gap-1">
        <span className="relative">
          {rep ? (
            // 行った県: 墨色の絵の上に、スタンプを押す。
            <span className="relative flex items-center justify-center" style={{ width: 92, height: 92 }}>
              <PrefArt id={id} size={56} className="absolute text-[var(--sumi)] opacity-45" />
              <Stamp place={rep} me={me} size={92} />
            </span>
          ) : (
            // まだの県: 点線の丸に、うすい絵(県名は下のラベルに出す)。
            <span aria-hidden="true" className="flex items-center justify-center rounded-full border-2 border-dashed text-[var(--sumi-light)]" style={{ width: 92, height: 92, borderColor: "var(--vac)" }}>
              <PrefArt id={id} size={56} className="opacity-70" />
            </span>
          )}
          {ps.length > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-[var(--accent-strong)] px-1.5 text-[12px] font-bold text-[var(--accent-ink)]">+{ps.length - 1}</span>}
        </span>
        <span className="text-[12px] text-[var(--sub)]">{rep ? `${name} ${ps.length}か所` : name}</span>
      </button>
    );
  };

  const countries = [...new Set(visited.filter((p) => p.country !== "JP").map((p) => p.country))];

  const body = () => {
    if (book === "pref") {
      if (page >= abroadIdx) {
        return (
          <PageBox left={<>海外</>} right={<>{countries.length}か国</>} pct={100}>
            {countries.map((c) => {
              const ps = visited.filter((p) => p.country === c);
              const rep = representative(ps);
              return (
                <button key={c} type="button" onClick={() => setList({ title: countryName(c), places: ps })} className="flex flex-col items-center gap-1">
                  <span className="relative">
                    {rep && <Stamp place={rep} me={me} size={92} />}
                    {ps.length > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-[var(--accent-strong)] px-1.5 text-[12px] font-bold text-[var(--accent-ink)]">+{ps.length - 1}</span>}
                  </span>
                  <span className="text-[12px] text-[var(--sub)]">{flag(c)} {countryName(c)}</span>
                </button>
              );
            })}
            <div className="flex flex-col items-center gap-1">
              <EmptyStamp label="？" sub="つぎの国" size={92} />
            </div>
          </PageBox>
        );
      }
      const r = REGIONS[page];
      const pr = regs[page];
      if (!r || !pr) return null;
      const done = pr.done === pr.total;
      return (
        <PageBox done={done} left={<>{r.name}</>} right={<>{done ? "🎉 コンプリート" : `${pr.done} / ${pr.total}`}</>} pct={(pr.done / pr.total) * 100}>
          {r.prefs.map(prefSlot)}
        </PageBox>
      );
    }
    if (book === "collection") {
      const c = COLLECTIONS[colSel];
      if (!c) return null;
      const regionItems = itemsByRegion(c);
      const items = regionItems[colReg] ?? [];
      const pr = collectionProgress(c, places, items);
      const done = pr.total > 0 && pr.done === pr.total;
      return (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {COLLECTIONS.map((x, i) => {
              const p = collectionProgress(x, places);
              return (
                <button key={x.id} type="button" aria-pressed={colSel === i} className={chipCls(colSel === i)} onClick={() => { setColSel(i); setColReg(0); }}>
                  {x.icon} {x.name} <small className="font-normal">{p.done}/{p.total}</small>
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="地方" className="flex flex-wrap gap-2">
            {REGIONS.map((r, i) => {
              const p = collectionProgress(c, places, regionItems[i] ?? []);
              return (
                <button key={r.name} type="button" aria-pressed={colReg === i} className={chipCls(colReg === i, p.total > 0 && p.done === p.total)} onClick={() => setColReg(i)}>
                  {r.name} <small className="font-normal">{p.done}/{p.total}</small>
                </button>
              );
            })}
          </div>
          <PageBox
            done={done}
            left={<>{c.icon} {c.name}・{REGIONS[colReg]?.name}</>} right={<>{done ? "🎉 コンプリート" : `${pr.done} / ${pr.total}`}</>}
            pct={pr.total ? (pr.done / pr.total) * 100 : 0}
            note={c.id === "factory" ? "多くは予約が必要です。行く前に、公式の案内を確認してください。" : undefined}
            grouped
          >
            {itemsByPref(items).map((g) => {
              const gp = collectionProgress(c, places, g.items);
              return (
                <div key={g.pref} className="col-span-3 flex flex-col gap-2">
                  <h3 className="text-[14px] font-bold">{prefName(g.pref)} <small className="font-normal text-[var(--sub)]">{gp.done} / {gp.total}</small></h3>
                  <div className="grid grid-cols-3 gap-3">
                    {g.items.map((it) => {
                      const hit = matchItem(it, places);
                      return (
                        <div key={it[0]} className="flex flex-col items-center gap-1">
                          {hit ? (
                            <Link href={`/place/${hit.id}`}><Stamp place={hit} me={me} size={76} /></Link>
                          ) : (
                            // まだ行っていない枠: 押すと知らせるだけ(旗を立てる入口は作らない。docs/SPEC.md §5.6・§10。#620)
                            <button type="button" aria-label={`${it[0]}・まだ行っていない場所`} className="rounded-full" onClick={() => toast("まだ行っていない場所です")}>
                              <EmptyStamp label={c.icon} size={76} />
                            </button>
                          )}
                          <span className="w-full truncate text-center text-[12px] text-[var(--sub)]">{it[0]}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </PageBox>
        </div>
      );
    }
    const years = yearList(places);
    const sel = year ?? years[0]?.year ?? null;
    if (sel === null) return <p className="py-6 text-center text-sm text-[var(--sub)]">まだスタンプがありません。</p>;
    const y = yearSummary(places, sel);
    return (
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="年" className="flex flex-wrap gap-2">
          {years.map((x) => (
            <button key={x.year} type="button" aria-pressed={sel === x.year} className={chipCls(sel === x.year)} onClick={() => setYear(x.year)}>
              {x.year}年 <small className="font-normal">{x.visits}回</small>
            </button>
          ))}
        </div>
        <PageBox left={<>{sel}年</>} right={<>{y.monthsFilled} / 12か月</>} pct={(y.monthsFilled / 12) * 100}>
          <p className="col-span-3 text-[13px] text-[var(--sub)]">{y.places}か所・のべ{y.visits}回・はじめての県 {firstTimePrefsInYear(places, sel)}</p>
          {y.months.map((m) => (
            <div key={m.month} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--line)] p-2">
              <b className="text-[13px]">{m.month}月</b>
              {m.placeIds.length === 0 ? (
                <span className="py-4 text-[12px] text-[var(--sub)]">まだ</span>
              ) : (
                <>
                  <div className="flex flex-wrap justify-center gap-1">
                    {m.placeIds.slice(0, 2).map((pid) => {
                      const p = places.find((x) => x.id === pid);
                      return p ? <Link key={pid} href={`/place/${pid}`}><Stamp place={p} me={me} size={48} /></Link> : null;
                    })}
                  </div>
                  <span className="text-[12px] text-[var(--sub)]">{m.placeIds.length > 2 ? `ほか${m.placeIds.length - 2}か所・` : ""}{m.firstDay.slice(5).replace("-", "/")}</span>
                </>
              )}
            </div>
          ))}
        </PageBox>
      </div>
    );
  };

  return (
    <Screen notice>
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <b>{t.prefs} / 47 都道府県</b>
          <button type="button" className="rounded-[10px] bg-[var(--amber-soft)] px-3 py-1.5 text-sm font-bold" onClick={() => setShowBadges(true)}>🏅 称号 {earned}/{badges.length}</button>
        </div>
        {bar((t.prefs / PREF_IDS.length) * 100)}
      </section>

      <div role="group" aria-label="帳の切り替え" className="grid grid-cols-3 gap-2">
        {([["pref", "都道府県"], ["collection", "コレクション"], ["year", "年ごと"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={book === k} className={chipCls(book === k)} onClick={() => setBook(k)}>{label}</button>
        ))}
      </div>

      {book === "pref" && (
        <div role="group" aria-label="ページ" className="flex flex-wrap gap-2">
          {REGIONS.map((r, i) => {
            const p = regs[i];
            const done = !!p && p.done === p.total;
            return (
              <button key={r.name} type="button" aria-pressed={page === i} className={chipCls(page === i, done)} onClick={() => setPage(i)}>
                {done ? "✓ " : ""}{r.name} <small className="font-normal">{p?.done}/{p?.total}</small>
              </button>
            );
          })}
          <button type="button" aria-pressed={page === abroadIdx} className={chipCls(page === abroadIdx)} onClick={() => setPage(abroadIdx)}>海外 <small className="font-normal">{countries.length}</small></button>
        </div>
      )}

      {body()}

      {list && (
        <Sheet title={list.title} onClose={() => setList(null)}>
          <h2 className="hand mb-2 text-[21px]">{list.title}の場所</h2>
          {list.places.map((p) => (
            <Link key={p.id} href={`/place/${p.id}`} className="flex items-center gap-3 border-b border-[var(--line)] py-2">
              <Stamp place={p} me={me} size={48} />
              <span className="font-bold">{p.name}</span>
            </Link>
          ))}
        </Sheet>
      )}
      {showBadges && (
        <Sheet title="称号" onClose={() => setShowBadges(false)}>
          <h2 className="hand mb-2 text-[21px]">称号 {earned}/{badges.length}</h2>
          <ul className="flex flex-col gap-2">
            {badges.map((b) => (
              <li key={b.id} className={`flex items-center gap-3 rounded-xl border p-3 ${b.earned ? "border-[var(--amber)] bg-[var(--amber-soft)]" : "border-[var(--line)] opacity-80"}`}>
                <span className="text-2xl" aria-hidden="true">{b.earned ? b.icon : "🔘"}</span>
                <span className="min-w-0 flex-1">
                  <b>{b.name}{b.earned && " ✓"}</b>
                  <span className="block text-[13px] text-[var(--sub)]">{b.desc}</span>
                  {!b.earned && <span className="block text-[12px] text-[var(--sub)]">{b.cur} / {b.goal}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </Screen>
  );
}

function PageBox({ left, right, pct, done = false, note, grouped = false, children }: { left: React.ReactNode; right: React.ReactNode; pct: number; done?: boolean; note?: string; grouped?: boolean; children: React.ReactNode }) {
  return (
    <section className={`rounded-2xl bg-[var(--paper)] p-3 ${done ? "ring-2 ring-[var(--amber)]" : "border border-[var(--line)]"}`}>
      <div className="mb-1 flex items-baseline justify-between gap-2 font-bold"><span className="min-w-0 truncate">{left}</span><span className="flex-none">{right}</span></div>
      <div className="mb-3">{bar(pct)}</div>
      {note && <p className="mb-2 text-[12px] text-[var(--sub)]">{note}</p>}
      <div className={grouped ? "flex flex-col gap-4" : "grid grid-cols-3 gap-3"}>{children}</div>
    </section>
  );
}

