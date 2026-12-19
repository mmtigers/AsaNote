"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { useShell } from "@/components/shellContext";
import { useAuth } from "@/lib/auth/AuthProvider";
import { updateCompany, type KadenState } from "@/lib/state";
import { commitState, useKadenState } from "@/lib/store";

// 設定 › うちのこと。おうちの名前・あなたの名前・家族の人数。
export default function MeSettingsPage() {
  const state = useKadenState();
  const { session, loading } = useAuth();
  return (
    <SettingsPage title="うちのこと" requireLogin signedIn={!!session} loading={loading || !state}>
      {state && <MeForm state={state} />}
    </SettingsPage>
  );
}

function MeForm({ state }: { state: KadenState }) {
  const shell = useShell();
  const c = state.company;
  const [name, setName] = useState(c.name);
  const [president, setPresident] = useState(c.president);
  const [family, setFamily] = useState(c.family);
  const [busy, setBusy] = useState(false);
  // 送れなかったときの理由(#588)。入れた内容は残し、ボタンを「もう一度送る」にする。
  const [failed, setFailed] = useState<string | null>(null);
  // 読み込み・リセットで家の値が変わったら、入力欄を合わせる。保存の途中と、送れなかったあとは、入れた内容を残す。
  const companyKey = `${c.name}|${c.president}|${c.family}`;
  const [seenKey, setSeenKey] = useState(companyKey);
  if (companyKey !== seenKey) {
    setSeenKey(companyKey);
    if (!busy && !failed) {
      setName(c.name);
      setPresident(c.president);
      setFamily(c.family);
    }
  }
  // サーバーに保存し終えてから「保存しました」を出す(#588)。
  const save = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const result = await commitState((s) =>
        updateCompany(s, {
          name: name.trim() || s.company.name,
          president: president.trim() || s.company.president,
          family,
        }),
      );
      if (!result.ok) {
        setFailed(result.message);
        return;
      }
      shell.toast("保存しました");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <div className="two">
        <div className="field">
          <label htmlFor="sName">おうちの名前（〇〇家）</label>
          <input id="sName" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sPres">あなたの名前</label>
          <input id="sPres" value={president} onChange={(e) => setPresident(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="sFam">家族の人数（今月のはたらきの目安に使います）</label>
        <select id="sFam" value={family} onChange={(e) => setFamily(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div className="stack">
        {failed && (
          <p role="alert" className="notice" id="meFailed" style={{ display: "block" }}>
            {failed}
            <br />
            入れた内容は残っています。通信を確かめて、「もう一度送る」を押してください。
          </p>
        )}
        <button className="btn primary block" type="button" disabled={busy} aria-describedby={failed ? "meFailed" : undefined} onClick={() => void save()}>
          {busy ? "保存しています…" : failed ? "もう一度送る" : "保存する"}
        </button>
      </div>
    </section>
  );
}
