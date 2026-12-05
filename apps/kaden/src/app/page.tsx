"use client";

import Link from "next/link";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { KadenAvatar } from "@/components/KadenAvatar";
import { IncidentCard, Loading, SampleBanner, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { releases } from "@/data/releases";
import { dueCount } from "@/lib/care";
import { CATALOG, MOOD } from "@/lib/catalog";
import { ds } from "@/lib/dates";
import { nameOf } from "@/lib/company";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { useKadenState } from "@/lib/store";
import { fmtH, sayOf, starOf, stats } from "@/lib/work";

// きょう: きょうの主役・できごと・今月のはたらき(docs/SPEC.md §6)。
export default function Home() {
  const state = useKadenState();
  const lastSeenVersion = useLastSeenVersion();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const list = stats(state, t);
  // 決めていないできごとと、きょう決めたもの(後日談を読めるように)を出す。
  const shown = state.incidents.filter((i) => i.pick === null || i.date === ds(t));
  const due = dueCount(state, t);
  const total = list.reduce((s, x) => s + x.m.sum, 0);
  const top = starOf(list, t);

  return (
    <main className="view">
      <SampleBanner state={state} />
      <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
      {!top ? (
        <section className="card">
          <h2>まだ家電がいません</h2>
          <p className="note">右上の「＋ 家電をふやす」から、うちの家電を登録してください。</p>
        </section>
      ) : (
        <>
          <section className="card enter">
            <h2>
              ✨ きょうの主役<small>タップでくわしく</small>
            </h2>
            <button className="today" type="button" onClick={() => shell.openEmp(top.star.e.id)}>
              <KadenAvatar kind={top.star.e.key} mood={MOOD[top.star.b.kind]} size={84} className="bob" />
              <span className="txt">
                <span className="nm">
                  {nameOf(top.star.e)}
                  <span className={`tag t-${top.star.b.kind}`}>{top.star.b.label}</span>
                </span>
                <span className="bubble">
                  {top.overworked ? `今月はいつもの${Math.round(top.star.m.ratio * 100)}%。${sayOf(top.star.e, "zangyo", t)}` : sayOf(top.star.e, top.star.b.kind, t)}
                </span>
              </span>
            </button>
          </section>

          {shown.map((i) => (
            <IncidentCard key={i.id} state={state} incident={i} />
          ))}

          {due > 0 && (
            <Link className="sample" href="/care" style={{ borderStyle: "solid", borderColor: "var(--line)", background: "var(--surface)" }}>
              <span>🧽 お手入れどきの家電が{due}台います</span>
              <span style={{ flex: 0, color: "var(--accent-text)", whiteSpace: "nowrap" }}>見る ›</span>
            </Link>
          )}

          <section className="card enter">
            <h2>
              📊 今月のはたらき
              <small>
                {t.getMonth() + 1}月1日〜{t.getDate()}日
              </small>
            </h2>
            <p className="hint">みんなで{fmtH(total)}。線が「いつもの量」です。</p>
            <div className="wl">
              {list.map(({ e, m, b }) => {
                const c = CATALOG[e.key];
                const always = "alwaysOn" in c;
                const w = always ? 83.3 : Math.min(100, (m.ratio / 1.2) * 100);
                return (
                  <button key={e.id} className="who" type="button" onClick={() => shell.openEmp(e.id)}>
                    <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={42} />
                    <span className="l1">
                      <span className="n">{c.name}</span>
                      <span className="r">{c.role}</span>
                      <span className="h">{fmtH(m.sum, always)}</span>
                    </span>
                    <span className="l2">
                      <span className={`track ${b.kind}`} style={{ ["--w" as string]: `${w.toFixed(1)}%` }}>
                        <i />
                        <u />
                      </span>
                      <span className={`tag t-${b.kind}`}>{b.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
      <p className="note" style={{ padding: "0 4px" }}>
        時間は、家電の種類・季節・家族の人数からの目安です。真ん中の「きろくする」で、がんばった日やおやすみの日を直せます。
      </p>
    </main>
  );
}
