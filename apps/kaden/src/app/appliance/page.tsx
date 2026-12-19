"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { KadenAvatar } from "@/components/KadenAvatar";
import { EventRow, Loading, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { careItems, CARE_LABEL } from "@/lib/care";
import { CATALOG, EVENT_KINDS, EVENT_KIND_ORDER, MOOD } from "@/lib/catalog";
import { daysBetween, ds, mdLabel } from "@/lib/dates";
import { ageYears, displayName, eventsOf, repairCount, sinceYear, STATUS_LABEL, statusOf, totalCost, warrantyOf } from "@/lib/events";
import { addEvent } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";
import { badgeOf, fmtH, monthOf, yen } from "@/lib/work";

// 家電のくわしい画面(?id=<家電の id>): 経歴・お手入れ・履歴(docs/SPEC.md v0.3)。
export default function AppliancePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}

function Detail() {
  const state = useKadenState();
  const params = useSearchParams();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const emp = state.emps.find((e) => e.id === params.get("id"));
  if (!emp) {
    return (
      <main className="view">
        <section className="card">
          <p className="note">この家電は見つかりませんでした。</p>
          <div className="stack">
            <Link className="btn block" href="/appliances">
              家電の一覧へ
            </Link>
          </div>
        </section>
      </main>
    );
  }
  const evs = eventsOf(state, emp.id);
  const st = statusOf(state, emp.id);
  const m = monthOf(state, emp, t);
  const b = badgeOf(state, emp, m, t);
  const care = careItems(state, t).filter((x) => x.e.id === emp.id);
  const warranty = warrantyOf(evs);
  const total = totalCost(evs);
  const always = "alwaysOn" in CATALOG[emp.key];
  const sub = [emp.maker, emp.model].filter(Boolean).join(" ");

  const doCare = (careKey: string, label: string) => {
    updateState((s) => addEvent(s, { emp: emp.id, kind: "care", date: ds(t), memo: null, amount: null, shop: null, careKey, warrantyUntil: null }).state);
    shell.toast(`${label}、残しました`);
  };

  return (
    <main className="view">
      <section className="card enter">
        <div className="hero">
          <KadenAvatar kind={emp.key} mood={st === "gone" ? "off" : MOOD[b.kind]} size={84} className={st === "using" ? "bob" : ""} />
          <div className="t">
            <h2>{displayName(emp)}</h2>
            <span className={`tag ${st === "broken" ? "t-nyuin" : st === "gone" ? "t-hima" : "t-kaikin"}`}>{STATUS_LABEL[st]}</span>
            {sub && <p className="note" style={{ marginTop: 6 }}>{sub}</p>}
          </div>
        </div>
        <div className="facts">
          <div>
            <b>{ageYears(state, emp, t)}年目</b>
            <small>{sinceYear(state, emp)}年から</small>
          </div>
          <div>
            <b>{total > 0 ? yen(total) : "—"}</b>
            <small>買った・なおした</small>
          </div>
          <div>
            <b>{repairCount(evs)}回</b>
            <small>なおした</small>
          </div>
        </div>
        {warranty && (
          <p className="note" style={{ marginTop: 10 }}>
            保証：{warranty}まで{warranty < ds(t) ? "（切れています）" : `（あと${daysBetween(ds(t), warranty)}日）`}
          </p>
        )}
        <div className="stack">
          <Link className="btn primary block" href={`/record?emp=${emp.id}`}>
            📝 この家電のことを残す
          </Link>
          <div className="two">
            {st === "broken" ? (
              <Link className="btn" href={`/record?emp=${emp.id}&kind=repaired`}>
                {EVENT_KINDS.repaired.icon} なおした
              </Link>
            ) : (
              <Link className="btn" href={`/record?emp=${emp.id}&kind=broke`}>
                {EVENT_KINDS.broke.icon} こわれた
              </Link>
            )}
            <button className="btn" type="button" onClick={() => shell.openEmpEdit(emp.id)}>
              ✏️ 名前・型番を直す
            </button>
          </div>
        </div>
      </section>

      {st === "using" && care.length > 0 && (
        <section className="card enter">
          <h2>🧽 お手入れ</h2>
          {care.map((it) => (
            <div className="carerow" key={it.k}>
              <span className="l">
                {it.label}
                <small>{it.last ? `前回 ${mdLabel(it.last)}（${it.since}日前）` : "まだ記録なし"}・目安 {it.every}日ごと</small>
              </span>
              <span className={`tag ${it.status === "due" ? "t-zangyo" : it.status === "soon" ? "t-futsu" : "t-kaikin"}`}>{CARE_LABEL[it.status]}</span>
              <button className="btn small" type="button" onClick={() => doCare(it.k, it.label)}>
                やった
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="card enter">
        <h2>
          📒 履歴<small>{evs.length}件</small>
        </h2>
        {evs.length ? (
          evs.map((ev) => <EventRow key={ev.id} state={state} ev={ev} showEmp={false} />)
        ) : (
          <p className="note">まだ何も残していません。「買った」から残すと、年数が正確になります。</p>
        )}
        <div className="chips2" style={{ marginTop: 10 }}>
          {EVENT_KIND_ORDER.filter((k) => k !== "care").map((k) => (
            <Link key={k} className="chip" href={`/record?emp=${emp.id}&kind=${k}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none", color: "inherit" }}>
              {EVENT_KINDS[k].icon} {EVENT_KINDS[k].label}
            </Link>
          ))}
        </div>
      </section>

      {st === "using" && (
        <section className="card">
          <h2>
            📊 今月のはたらき<small>目安</small>
          </h2>
          <p className="note">
            {fmtH(m.sum, always)}（{b.label}）。家電の種類・季節・家族の人数からの目安で、こわれている間は0です。
          </p>
        </section>
      )}
    </main>
  );
}
