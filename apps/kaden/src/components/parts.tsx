"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { INCIDENTS, OPTIONS, PICK_MOOD, type Pick } from "@/lib/catalog";
import { nameOf } from "@/lib/company";
import { mdLabel, noon } from "@/lib/dates";
import { decideIncident, type Incident, type KadenState } from "@/lib/state";
import { updateState } from "@/lib/store";
import { KadenAvatar } from "./KadenAvatar";
import { useShell } from "./shellContext";

/** 端末の今日(正午)。描画のたびに作り直す(日付をまたいで開きっぱなしでも追いつく)。 */
export function today(): Date {
  return noon(new Date());
}

/** 読み込み中(サーバーの描画とハイドレーションのあいだ)。 */
export function Loading() {
  return (
    <main className="view" aria-busy="true">
      <section className="card">
        <p className="note">読み込み中…</p>
      </section>
    </main>
  );
}

export function SampleBanner({ state }: { state: KadenState }) {
  const shell = useShell();
  if (!state.sample) return null;
  return (
    <div className="sample">
      <span>いまは見本の家を表示しています。</span>
      <button className="btn small primary" type="button" onClick={shell.openStart}>
        うちの家で始める
      </button>
    </div>
  );
}

export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const shell = useShell();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  return (
    <div
      className="scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) shell.close();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab" />
        <div className="sh">
          <h2>{title}</h2>
          <button ref={closeRef} className="x" type="button" onClick={shell.close} aria-label="閉じる">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function IncidentCard({ state, incident }: { state: KadenState; incident: Incident }) {
  const shell = useShell();
  const emp = state.emps.find((e) => e.id === incident.emp);
  const name = emp ? nameOf(emp) : "前にいた家電";
  const tpl = INCIDENTS[incident.tpl];
  const done = incident.pick !== null;
  const decide = (pick: Pick) => {
    updateState((s) => decideIncident(s, incident.id, pick));
    shell.toast(pick === 2 ? "ボーナスなし…しょんぼり" : "決めました");
    if (pick === 0 || pick === 3) shell.confetti();
  };
  return (
    <section className={`ev enter${done ? " done" : ""}`} aria-label={`できごと：${tpl.title}`}>
      <div className="head">
        <KadenAvatar kind={emp?.key ?? "fridge"} mood={done ? PICK_MOOD[incident.pick!] : "busy"} size={54} className={done ? "" : "bob"} />
        <div style={{ minWidth: 0 }}>
          <div className="meta">{mdLabel(incident.date)}のできごと</div>
          <h3>
            {done ? "" : "⚡ "}
            {tpl.title}
          </h3>
        </div>
      </div>
      <p>{tpl.body.replaceAll("{n}", name)}</p>
      {done ? (
        <div className="after">
          <b>{OPTIONS[incident.pick!]}にしました</b>
          {tpl.after[incident.pick!]}
        </div>
      ) : (
        <>
          <p className="q">どうする？</p>
          <div className="opts">
            {OPTIONS.map((o, k) => (
              <button key={o} className={`btn${k === 3 ? " primary" : ""}`} type="button" onClick={() => decide(k as Pick)}>
                {o}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function copyText(text: string, onDone: (ok: boolean) => void) {
  try {
    navigator.clipboard.writeText(text).then(
      () => onDone(true),
      () => onDone(false),
    );
  } catch {
    onDone(false);
  }
}
