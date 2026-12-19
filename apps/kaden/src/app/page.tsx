"use client";

import Link from "next/link";
import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { KadenAvatar } from "@/components/KadenAvatar";
import { EventRow, Loading, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { releases } from "@/data/releases";
import { careItems, CARE_LABEL } from "@/lib/care";
import { CATALOG, MOOD } from "@/lib/catalog";
import { daysBetween, ds } from "@/lib/dates";
import { displayName, newestFirst } from "@/lib/events";
import { useLastSeenVersion } from "@/lib/releaseSeen";
import { addEvent } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";
import { fmtH, stats } from "@/lib/work";

// きょう: お手入れの時期・最近のできごと・今月のはたらき(docs/SPEC.md v0.3)。
export default function Home() {
  const state = useKadenState();
  const lastSeenVersion = useLastSeenVersion();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const recent = newestFirst(state.events).slice(0, 5);
  const careList = careItems(state, t).filter((x) => x.status === "due" || x.status === "soon").slice(0, 4);
  const list = stats(state, t);
  const total = list.reduce((s, x) => s + x.m.sum, 0);

  const doCare = (empId: string, careKey: string, label: string) => {
    updateState((s) => addEvent(s, { emp: empId, kind: "care", date: ds(t), memo: null, amount: null, shop: null, careKey, warrantyUntil: null }).state);
    shell.toast(`${label}、残しました`);
  };

  return (
    <main className="view">
      <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
      {state.emps.length === 0 && (
        <section className="card">
          <h2>まだ家電がありません</h2>
          <p className="note" style={{ marginBottom: 10 }}>うちにある家電を登録すると、買った・お手入れした・こわれた・なおした、を残せます。</p>
          <button className="btn primary block" type="button" onClick={shell.openHire}>
            ＋ 家電をふやす
          </button>
        </section>
      )}

      {state.emps.length > 0 && (
        <section className="card enter">
          <h2>
            🧽 お手入れの時期<small>目安の間隔で表示</small>
          </h2>
          {careList.length ? (
            careList.map((it) => (
              <div className="carerow" key={`${it.e.id}:${it.k}`}>
                <KadenAvatar kind={it.e.key} mood={it.status === "due" ? "sad" : "happy"} size={36} />
                <span className="l">
                  {displayName(it.e)}
                  <small>
                    {it.label}・{it.last ? `前回 ${daysBetween(it.last, ds(t))}日前` : "まだ記録なし"}
                  </small>
                </span>
                <span className={`tag ${it.status === "due" ? "t-zangyo" : "t-futsu"}`}>{CARE_LABEL[it.status]}</span>
                <button className="btn small" type="button" onClick={() => doCare(it.e.id, it.k, it.label)}>
                  やった
                </button>
              </div>
            ))
          ) : (
            <p className="note">いまのところ、お手入れどきの家電はありません。</p>
          )}
        </section>
      )}

      {state.emps.length > 0 && (
        <section className="card enter">
          <h2>
            📒 最近のできごと
            <small>
              <Link href="/history" style={{ color: "var(--accent-text)" }}>
                ぜんぶ見る ›
              </Link>
            </small>
          </h2>
          {recent.length ? (
            recent.map((ev) => <EventRow key={ev.id} state={state} ev={ev} />)
          ) : (
            <p className="note">まだ何も残していません。真ん中の「きろくする」から、買ったとき・お手入れしたとき・こわれたときを残しましょう。</p>
          )}
        </section>
      )}

      {list.length > 0 && (
        <section className="card enter">
          <h2>
            📊 今月のはたらき
            <small>
              {t.getMonth() + 1}月1日〜{t.getDate()}日
            </small>
          </h2>
          <p className="hint">みんなで{fmtH(total)}（目安）。線が「いつもの量」です。</p>
          <div className="wl">
            {list.slice(0, 3).map(({ e, m, b }) => {
              const c = CATALOG[e.key];
              const always = "alwaysOn" in c;
              const w = always ? 83.3 : Math.min(100, (m.ratio / 1.2) * 100);
              return (
                <Link key={e.id} className="who" href={`/appliance?id=${e.id}`}>
                  <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={42} />
                  <span className="l1">
                    <span className="n">{displayName(e)}</span>
                    <span className="h">{fmtH(m.sum, always)}</span>
                  </span>
                  <span className="l2">
                    <span className={`track ${b.kind}`} style={{ ["--w" as string]: `${w.toFixed(1)}%` }}>
                      <i />
                      <u />
                    </span>
                    <span className={`tag t-${b.kind}`}>{b.label}</span>
                  </span>
                </Link>
              );
            })}
          </div>
          {list.length > 3 && (
            <p className="note" style={{ marginTop: 8 }}>
              ほかの家電は、<Link href="/appliances" style={{ color: "var(--accent-text)" }}>家電のページ</Link>から見られます。
            </p>
          )}
        </section>
      )}
    </main>
  );
}
