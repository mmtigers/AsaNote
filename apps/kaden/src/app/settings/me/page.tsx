"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { useShell } from "@/components/shellContext";
import { useAuth } from "@/lib/auth/AuthProvider";
import { updateCompany, type KadenState } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";

// 設定 › うちのこと。おうちの名前・あなたの名前・家族の人数。
export default function MeSettingsPage() {
  const state = useKadenState();
  const { session, loading } = useAuth();
  return (
    <SettingsPage title="うちのこと" requireLogin signedIn={!!session} loading={loading || !state}>
      {/* 保存し直したとき(読み込み・リセット)に入力欄を作り直すため、内容で key を変える。 */}
      {state && <MeForm key={`${state.company.name}|${state.company.president}|${state.company.family}`} state={state} />}
    </SettingsPage>
  );
}

function MeForm({ state }: { state: KadenState }) {
  const shell = useShell();
  const c = state.company;
  const [name, setName] = useState(c.name);
  const [president, setPresident] = useState(c.president);
  const [family, setFamily] = useState(c.family);
  const save = () => {
    updateState((s) =>
      updateCompany(s, {
        name: name.trim() || s.company.name,
        president: president.trim() || s.company.president,
        family,
      }),
    );
    shell.toast("保存しました");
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
        <button className="btn primary block" type="button" onClick={save}>
          保存する
        </button>
      </div>
    </section>
  );
}
