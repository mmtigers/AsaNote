"use client";

import Link from "next/link";
import { KadenAvatar } from "@/components/KadenAvatar";
import { Loading, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { MOOD } from "@/lib/catalog";
import { ageYears, currentEmps, displayName, goneEmps, STATUS_LABEL, statusOf } from "@/lib/events";
import { useKadenState } from "@/lib/store";
import { badgeOf, monthOf } from "@/lib/work";

// 家電: うちの家電の一覧。手放したものは、たたんでおく(docs/SPEC.md v0.3)。
export default function AppliancesPage() {
  const state = useKadenState();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const now = currentEmps(state);
  const gone = goneEmps(state);
  return (
    <main className="view">
      <section className="card enter">
        <h2>
          🔌 うちの家電<small>{now.length}台</small>
        </h2>
        <div style={{ display: "grid", gap: 10 }}>
          {now.map((e) => {
            const b = badgeOf(state, e, monthOf(state, e, t), t);
            const st = statusOf(state, e.id);
            const sub = [e.maker, e.model].filter(Boolean).join(" ");
            return (
              <Link key={e.id} className="apcard" href={`/appliance?id=${e.id}`}>
                <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={52} />
                <span className="t">
                  <b>
                    {displayName(e)}
                    <span className={`tag ${st === "broken" ? "t-nyuin" : "t-kaikin"}`}>{STATUS_LABEL[st]}</span>
                  </b>
                  <small>
                    {ageYears(state, e, t)}年目{sub ? `・${sub}` : ""}
                  </small>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            );
          })}
        </div>
        <div className="stack">
          <button className="btn block" type="button" onClick={shell.openHire}>
            ＋ 家電をふやす
          </button>
        </div>
      </section>
      {gone.length > 0 && (
        <section className="card">
          <details>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 15 }}>👋 手放した家電（{gone.length}台）</summary>
            <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
              {gone.map((e) => (
                <Link key={e.id} className="apcard" href={`/appliance?id=${e.id}`}>
                  <KadenAvatar kind={e.key} mood="off" size={44} />
                  <span className="t">
                    <b>{displayName(e)}</b>
                    <small>{ageYears(state, e, t)}年使いました</small>
                  </span>
                  <span aria-hidden="true">›</span>
                </Link>
              ))}
            </div>
          </details>
        </section>
      )}
    </main>
  );
}
