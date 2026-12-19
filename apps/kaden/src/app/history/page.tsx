"use client";

import Link from "next/link";
import { useState } from "react";
import { KadenAvatar } from "@/components/KadenAvatar";
import { EventRow, Loading, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { careItems, CARE_LABEL } from "@/lib/care";
import { CATALOG, EVENT_KINDS, EVENT_KIND_ORDER, MOOD, type EventKind } from "@/lib/catalog";
import { daysBetween, ds } from "@/lib/dates";
import { displayName, newestFirst } from "@/lib/events";
import { addEvent, type KadenState } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";
import { fmtH, stats, yen } from "@/lib/work";

// 履歴の上にまとめる: お手入れの時期と、今月のはたらき(小さめ)。
function Summary({ state }: { state: KadenState }) {
  const shell = useShell();
  const t = today();
  const careList = careItems(state, t).filter((x) => x.status === "due" || x.status === "soon").slice(0, 4);
  const list = stats(state, t);
  const total = list.reduce((s, x) => s + x.m.sum, 0);
  const doCare = (empId: string, careKey: string, label: string) => {
    updateState((s) => addEvent(s, { emp: empId, kind: "care", date: ds(t), memo: null, amount: null, shop: null, careKey, warrantyUntil: null }).state);
    shell.toast(`${label}、残しました`);
  };
  if (state.emps.length === 0) {
    return (
      <section className="card">
        <h2>まだ家電がありません</h2>
        <p className="note" style={{ marginBottom: 10 }}>うちにある家電を登録すると、買った・お手入れした・こわれた・なおした、を残せます。</p>
        <button className="btn primary block" type="button" onClick={shell.openHire}>
          ＋ 家電をふやす
        </button>
      </section>
    );
  }
  return (
    <>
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
      {list.length > 0 && (
        <section className="card enter">
          <h2>
            📊 今月のはたらき
            <small>
              {t.getMonth() + 1}月1日〜{t.getDate()}日
            </small>
          </h2>
          <p className="hint">みんなで{fmtH(total)}（目安）。</p>
          <div className="wl">
            {list.slice(0, 3).map(({ e, m, b }) => {
              const always = "alwaysOn" in CATALOG[e.key];
              return (
                <Link key={e.id} className="who" href={`/appliance?id=${e.id}`}>
                  <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={34} />
                  <span className="l1">
                    <span className="n">{displayName(e)}</span>
                    <span className="h">{fmtH(m.sum, always)}</span>
                  </span>
                  <span className={`tag t-${b.kind}`}>{b.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

// 履歴: 家じゅうのできごとを新しい順に(docs/SPEC.md v0.3)。種類・家電で絞れる。
export default function HistoryPage() {
  const state = useKadenState();
  const [kind, setKind] = useState<EventKind | null>(null);
  const [empId, setEmpId] = useState<string>("");
  if (!state) return <Loading />;
  const all = newestFirst(state.events);
  const list = all.filter((e) => (!kind || e.kind === kind) && (!empId || e.emp === empId));
  const spent = list.reduce((s, e) => s + (e.kind === "bought" || e.kind === "repaired" ? (e.amount ?? 0) : 0), 0);
  // 年ごとにまとめる(新しい年が上)
  const years = [...new Set(list.map((e) => e.date.slice(0, 4)))];

  return (
    <main className="view">
      <Summary state={state} />
      <Link className="btn block" href="/appliances">
        🔌 家電の一覧を見る（{state.emps.length}台）
      </Link>
      <section className="card enter">
        <h2>
          📒 履歴<small>{list.length}件</small>
        </h2>
        <div className="chips2" role="group" aria-label="できごとの種類で絞る">
          <button type="button" className="chip" aria-pressed={kind === null} onClick={() => setKind(null)}>
            すべて
          </button>
          {EVENT_KIND_ORDER.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
              {EVENT_KINDS[k].icon} {EVENT_KINDS[k].label}
            </button>
          ))}
        </div>
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="hEmp">家電で絞る</label>
          <select id="hEmp" value={empId} onChange={(e) => setEmpId(e.target.value)}>
            <option value="">ぜんぶの家電</option>
            {state.emps.map((e) => (
              <option key={e.id} value={e.id}>
                {displayName(e)}
              </option>
            ))}
          </select>
        </div>
        {spent > 0 && <p className="hint" style={{ margin: "10px 0 0" }}>買った・なおしたの金額の合計：{yen(spent)}</p>}
      </section>
      {list.length === 0 ? (
        <section className="card">
          <p className="note">{all.length ? "条件に合うできごとはありません。" : "まだ何も残していません。真ん中の「きろくする」から残せます。"}</p>
        </section>
      ) : (
        years.map((y) => (
          <section className="card" key={y}>
            <h2>{y}年</h2>
            {list.filter((e) => e.date.startsWith(y)).map((ev) => (
              <EventRow key={ev.id} state={state} ev={ev} />
            ))}
          </section>
        ))
      )}
    </main>
  );
}
