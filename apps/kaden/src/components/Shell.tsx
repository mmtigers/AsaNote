"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BottomNav, type BottomNavItem } from "@note/core/platform/components/BottomNav";
import { dayLabel, noon } from "@/lib/dates";
import { useKadenState } from "@/lib/store";
import type { KadenState } from "@/lib/state";
import { ShellContext, type ShellApi } from "./shellContext";
import { CompanySheet, EmpSheet, HireSheet, StartSheet } from "./sheets";

// 下のタブ(あさノート・よるノートと同じ5項目・真ん中が丸い主ボタン)。
const NAV_ITEMS: readonly BottomNavItem[] = [
  { href: "/", label: "きょう", icon: "🏠" },
  { href: "/thanks", label: "ありがとう", icon: "🧾" },
  { href: "/record", label: "きろくする", icon: "📝", primary: true },
  { href: "/care", label: "お手入れ", icon: "🧽" },
  { href: "/settings", label: "設定", icon: "⚙️" },
];

type SheetState =
  | { kind: "emp"; id: string; fresh?: boolean }
  | { kind: "hire" }
  | { kind: "start" }
  | { kind: "company" }
  | null;

const CONFETTI_COLORS = ["#F2B21B", "#FF8A9A", "#7CC4FF", "#8FDCCF", "#C3B4F5", "#FFB096"];

export function Shell({ children }: { children: ReactNode }) {
  const state = useKadenState();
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
    openEmp: (id, fresh) => setSheet({ kind: "emp", id, fresh }),
    openHire: () => setSheet({ kind: "hire" }),
    openStart: () => setSheet({ kind: "start" }),
    openCompany: () => setSheet({ kind: "company" }),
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
      {children}
      {state && sheet && <SheetHost state={state} sheet={sheet} />}
      <div className="toast" role="status" hidden={!toastText}>
        {toastText}
      </div>
      <BottomNav items={NAV_ITEMS} hasDraft={false} onHomeReselect={() => window.scrollTo(0, 0)} />
    </ShellContext.Provider>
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
          <button className="pillbtn" type="button" onClick={onHire}>
            ＋ 家電をふやす
          </button>
        </div>
        {/* 日付は端末の時刻で決まるので、読み込みが終わってから出す(サーバーの描画とずれないように)。 */}
        <p className="daylabel">{state ? `${dayLabel(noon(new Date()))}のようす` : " "}</p>
      </div>
    </header>
  );
}

function SheetHost({ state, sheet }: { state: KadenState; sheet: NonNullable<SheetState> }) {
  switch (sheet.kind) {
    case "emp":
      return <EmpSheet state={state} id={sheet.id} fresh={sheet.fresh} />;
    case "hire":
      return <HireSheet />;
    case "start":
      return <StartSheet />;
    case "company":
      return <CompanySheet state={state} />;
  }
}
