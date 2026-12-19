"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BottomNav, type BottomNavItem } from "@note/core/platform/components/BottomNav";
import { dayLabel, noon } from "@/lib/dates";
import { useAuth } from "@/lib/auth/AuthProvider";
import { dismissNotice, refreshIfIdle, reload, setUser, useKadenState, useKadenStatus, type KadenStatus } from "@/lib/store";
import type { KadenState } from "@/lib/state";
import { ShellContext, type ShellApi } from "./shellContext";
import { EmpEditSheet, EventSheet, HireSheet, StartSheet } from "./sheets";
import { KadenAvatar } from "./KadenAvatar";
import { Loading } from "./parts";

// 下のタブ(5項目・真ん中が丸い主ボタン)。左右の「検討中」は、これから足す画面の場所取りで、押せない(中身は未定)。
// 開いたときの最初の画面は、真ん中の「記録する」(「/」)。
const NAV_ITEMS: readonly BottomNavItem[] = [
  { href: "#upcoming-1", label: "検討中", icon: "🔒", upcoming: true },
  { href: "/history", label: "履歴", icon: "📒" },
  { href: "/", label: "記録する", icon: "📝", primary: true },
  { href: "#upcoming-2", label: "検討中", icon: "🔒", upcoming: true },
  { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true },
];

type SheetState =
  | { kind: "event"; id: string }
  | { kind: "empEdit"; id: string }
  | { kind: "hire"; forBought?: boolean }
  | { kind: "start" }
  | null;

const CONFETTI_COLORS = ["#F2B21B", "#FF8A9A", "#7CC4FF", "#8FDCCF", "#C3B4F5", "#FFB096"];

// 家を見せる画面。ここだけ、家が読めるまで案内(ログイン・はじめる)を出す。
// ほかの画面(ログイン・更新履歴・設定の家族とアカウント・見つからないページ)は、いつでも開ける。
// 設定の入り口(カード一覧)・家族・アカウント・ほかのノートは、家が無くても開ける(家族のグループに先に入れるように。SPEC §9.5)。ログインの要否は、その画面が出し分ける。
// 設定の中でも、うちのこと・データ・うちの会社は家の中身を使うので、家が読めてから。
const HOME_PATHS = ["/", "/history", "/appliances", "/appliance", "/settings/me", "/settings/data", "/settings/company"];

export function Shell({ children }: { children: ReactNode }) {
  const state = useKadenState();
  const { status, notice } = useKadenStatus();
  const { session, loading: authLoading } = useAuth();
  const pathname = usePathname() ?? "/";
  const signedInId = session?.user.id ?? null;

  // ログインの状態が決まったら、家を読む(未ログインなら、ログインの案内を出す)。
  useEffect(() => {
    if (authLoading) return;
    void setUser(signedInId);
  }, [authLoading, signedInId]);

  // アプリに戻ったとき、家族の変更を拾う(SPEC §9.4)。
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfIdle();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((message: string) => {
    setToastText(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(null), 2400);
  }, []);

  const confetti = useCallback(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 40; i++) {
      const s = document.createElement("span");
      s.className = "confetti";
      s.style.left = `${Math.random() * 100}vw`;
      s.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length] ?? "#F2B21B";
      s.style.setProperty("--dx", `${Math.random() * 160 - 80}px`);
      s.style.setProperty("--r", `${Math.random() * 720 - 360}deg`);
      s.style.animationDelay = `${Math.random() * 0.4}s`;
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 2300);
    }
  }, []);

  const api: ShellApi = {
    openEvent: (id) => setSheet({ kind: "event", id }),
    openEmpEdit: (id) => setSheet({ kind: "empEdit", id }),
    openHire: () => setSheet({ kind: "hire" }),
    openHireForBought: () => setSheet({ kind: "hire", forBought: true }),
    openStart: () => setSheet({ kind: "start" }),
    close: () => setSheet(null),
    toast,
    confetti,
  };

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  return (
    <ShellContext.Provider value={api}>
      <Header state={state} onHire={api.openHire} />
      {notice && (
        <div className="view" style={{ paddingBottom: 0 }}>
          <p role="alert" className="notice">
            {notice}
            <button type="button" className="pillbtn" onClick={dismissNotice}>
              閉じる
            </button>
          </p>
        </div>
      )}
      {!HOME_PATHS.includes(pathname) || (status.kind === "ready" && state) ? (
        children
      ) : (
        <Gate status={status} onStart={api.openStart} />
      )}
      {sheet && (state || sheet.kind === "start") && <SheetHost state={state} sheet={sheet} />}
      <div className="toast" role="status" hidden={!toastText}>
        {toastText}
      </div>
      <BottomNav items={NAV_ITEMS} hasDraft={false} onHomeReselect={() => window.scrollTo(0, 0)} />
    </ShellContext.Provider>
  );
}

/** 家を見せられないときの画面(読み込み中・未ログイン・家が無い・読めない)。 */
function Gate({ status, onStart }: { status: KadenStatus; onStart: () => void }) {
  if (status.kind === "loading" || status.kind === "ready") return <Loading />;
  if (status.kind === "error") {
    return (
      <main className="view">
        <section className="card">
          <h2>読み込めませんでした</h2>
          <p className="note" style={{ marginBottom: 12 }}>
            {status.message}
          </p>
          <button className="btn primary block" type="button" onClick={() => void reload({ migrate: true })}>
            もう一度読み込む
          </button>
        </section>
      </main>
    );
  }
  if (status.kind === "signedOut") {
    return (
      <main className="view">
        <section className="card enter">
          <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
            {(["fridge", "aircon", "washer", "rice"] as const).map((k) => (
              <KadenAvatar key={k} kind={k} mood="happy" size={46} className="bob" />
            ))}
          </div>
          <p style={{ margin: "10px 0 6px", textAlign: "center", fontWeight: 700 }}>ログインして、うちの家電の履歴をのこそう</p>
          <p className="note" style={{ marginBottom: 12 }}>
            買った・お手入れした・こわれた・なおした・手放した、を家電ごとに残す履歴帳です。家族で同じ記録を見られるように、サーバーに保存します。あさノート・よるノートなど、ほかのノートと同じアカウントで使えます。
          </p>
          <Link className="btn primary block" href="/login">
            ログインする
          </Link>
          <p className="note" style={{ marginTop: 10 }}>
            この端末に前のバージョンの記録があれば、ログインしたときに家電だけ引き継ぎます（端末の記録は消しません）。
          </p>
        </section>
      </main>
    );
  }
  return (
    <main className="view">
      <section className="card enter">
        <h2>🏠 うちの家をつくる</h2>
        <p className="note" style={{ marginBottom: 12 }}>
          苗字・家族の人数・うちにいる家電を選ぶと、はじまります。
        </p>
        <button className="btn primary block" type="button" onClick={onStart}>
          はじめる
        </button>
      </section>
      <section className="card">
        <h2>👨‍👩‍👧 家族がもう使っているとき</h2>
        <p className="note" style={{ marginBottom: 12 }}>
          先に家族のグループに入ると、家族と同じ家を見られます。招待コードは、家族の「設定 › 家族」で作れます。
        </p>
        <Link className="btn block" href="/settings/family">
          家族のグループに入る
        </Link>
      </section>
    </main>
  );
}

function Header({ state, onHire }: { state: KadenState | null; onHire: () => void }) {
  return (
    <header className="top">
      <div className="in">
        <div className="hrow">
          <h1>
            🔌 かでんノート<small>〜うちの家電の毎日〜</small>
          </h1>
          {state && (
            <button className="pillbtn" type="button" onClick={onHire}>
              ＋ 家電をふやす
            </button>
          )}
        </div>
        {/* 日付は端末の時刻で決まるので、読み込みが終わってから出す(サーバーの描画とずれないように)。 */}
        <p className="daylabel">{state ? `${dayLabel(noon(new Date()))}` : " "}</p>
      </div>
    </header>
  );
}

function SheetHost({ state, sheet }: { state: KadenState | null; sheet: NonNullable<SheetState> }) {
  if (sheet.kind === "start") return <StartSheet />;
  if (!state) return null;
  switch (sheet.kind) {
    case "event":
      return <EventSheet state={state} id={sheet.id} />;
    case "empEdit":
      return <EmpEditSheet state={state} id={sheet.id} />;
    case "hire":
      return <HireSheet forBought={sheet.forBought} />;
  }
}
