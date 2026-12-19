"use client";

import { useId, useRef, type ReactNode } from "react";
import { Dialog } from "@note/core/platform/components/Dialog";
import { CATALOG, EVENT_KINDS } from "@/lib/catalog";
import { mdLabel, noon } from "@/lib/dates";
import { displayName } from "@/lib/events";
import type { KadenEvent, KadenState } from "@/lib/state";
import { usePhotoUrls } from "@/lib/usePhotoUrls";
import { yen } from "@/lib/work";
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

/** 下から出るシート。フォーカスの閉じ込め・戻し先・Esc・背面のスクロールの固定は core の Dialog(#525)。見た目は globals.css の .scrim・.sheet。 */
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const shell = useShell();
  const closeRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  return (
    <Dialog open onClose={shell.close} labelledBy={headingId} initialFocusRef={closeRef} overlayClassName="scrim" className="sheet">
      <div className="grab" />
      <div className="sh">
        <h2 id={headingId}>{title}</h2>
        <button ref={closeRef} className="x" type="button" onClick={shell.close} aria-label="閉じる">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {children}
    </Dialog>
  );
}

/** 写真のサムネイル(タップで大きく開く)。 */
export function PhotoThumbs({
  paths,
  onRemove,
  removed,
  onRestore,
}: {
  paths: readonly string[];
  onRemove?: (path: string) => void;
  /** 外す印を付けた写真(直すの画面。保存するまでは消さず、薄く出して「戻す」を置く。#516)。 */
  removed?: ReadonlySet<string>;
  onRestore?: (path: string) => void;
}) {
  const urls = usePhotoUrls(paths);
  if (!paths.length) return null;
  return (
    <div className="thumbs">
      {paths.map((p) => {
        const url = urls.get(p);
        return (
          <span className="th" key={p} style={removed?.has(p) ? { opacity: 0.45 } : undefined}>
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer" aria-label="写真を大きく見る">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="できごとの写真" loading="lazy" />
              </a>
            ) : (
              <span className="ph" aria-hidden="true" />
            )}
            {removed?.has(p) && onRestore ? (
              <button type="button" className="rm" aria-label="外すのをやめる(写真を戻す)" onClick={() => onRestore(p)}>
                ↩
              </button>
            ) : (
              onRemove && (
                <button type="button" className="rm" aria-label="この写真を外す" onClick={() => onRemove(p)}>
                  ×
                </button>
              )
            )}
          </span>
        );
      })}
    </div>
  );
}

/** できごとの1行(履歴・きょう・家電のくわしい画面で共通)。タップで直せる。 */
export function EventRow({ state, ev, showEmp = true }: { state: KadenState; ev: KadenEvent; showEmp?: boolean }) {
  const shell = useShell();
  const emp = state.emps.find((e) => e.id === ev.emp);
  const kind = EVENT_KINDS[ev.kind];
  const paths = state.photos.filter((p) => p.event === ev.id).map((p) => p.path);
  const detail = [ev.kind === "care" && ev.careKey && emp ? CATALOG[emp.key].care.find((c) => c.k === ev.careKey)?.label : null, ev.shop, ev.amount !== null ? yen(ev.amount) : null]
    .filter(Boolean)
    .join(" ・ ");
  return (
    <button type="button" className="evrow" onClick={() => shell.openEvent(ev.id)}>
      <span className={`kdot k-${kind.tone}`} aria-hidden="true">
        {kind.icon}
      </span>
      <span className="body">
        <span className="top">
          <b>{showEmp && emp ? `${displayName(emp)}${ev.kind === "broke" ? "が" : "を"}${kind.label}` : kind.label}</b>
          <small>{mdLabel(ev.date)}</small>
        </span>
        {detail && <span className="sub">{detail}</span>}
        {ev.memo && <span className="memo">{ev.memo}</span>}
        {paths.length > 0 && <span className="sub">📷 写真{paths.length}枚</span>}
      </span>
    </button>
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
