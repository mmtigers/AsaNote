"use client";

import Link from "next/link";
import { useState } from "react";
import { noteApps } from "@note/core/platform/noteApps";
import { copyText, Loading } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { parseState, updateCompany, type KadenState } from "@/lib/state";
import { clearLocalRecords, leftoverLocalRecords, resetState, saveState, updateState, useKadenState } from "@/lib/store";

// 設定: うちのこと・家族とアカウント・データ・うらメニュー(docs/SPEC.md v0.3)。
export default function SettingsPage() {
  const state = useKadenState();
  if (!state) return <Loading />;
  // 保存し直したとき(読み込み・リセット)に入力欄を作り直すため、内容で key を変える。
  return <Settings key={`${state.company.name}|${state.company.president}|${state.company.family}`} state={state} />;
}

function Settings({ state }: { state: KadenState }) {
  const shell = useShell();
  const c = state.company;
  const [name, setName] = useState(c.name);
  const [president, setPresident] = useState(c.president);
  const [family, setFamily] = useState(c.family);
  const [data, setData] = useState<{ mode: "export" | "import"; text: string } | null>(null);
  const [askReset, setAskReset] = useState(false);
  // 引き継がずに端末に残った v0.1 の記録(docs/SPEC.md §9.5)。最初の描画のときに1回だけ読む。
  const [leftover] = useState(() => leftoverLocalRecords());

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
  const doImport = () => {
    const s = parseState(data?.text ?? "");
    if (!s) {
      shell.toast("読み込めませんでした。全部コピーされているか確かめてください");
      return;
    }
    void saveState(s);
    setData(null);
    shell.toast("読み込みました");
  };

  return (
    <main className="view">
      <section className="card">
        <h2>🏠 うちのこと</h2>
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

      <section className="card">
        <h2>👨‍👩‍👧 家族とアカウント</h2>
        <div className="stack" style={{ marginTop: 0 }}>
          <Link className="btn block" href="/settings/family">
            家族（グループ・招待）
          </Link>
          <Link className="btn block" href="/settings/account">
            アカウント（ログアウト・退会）
          </Link>
        </div>
      </section>

      <section className="card">
        <h2>💾 データ</h2>
        <p className="note" style={{ marginBottom: 10 }}>
          記録はサーバーに保存されていて、ログインすればどのスマホでも見られます。「書き出す」で、いまの記録を文字にして手元に残せます。「読み込む」は、書き出した記録で、家族みんなの家を置き換えます。
        </p>
        {leftover && (
          <p className="note" style={{ marginBottom: 10 }}>
            この端末に、前のバージョンの記録が残っています（家電だけ引き継ぎました。ほかの記録は書き出せます）。
            <button className="btn small" type="button" style={{ marginLeft: 6 }} onClick={() => setData({ mode: "export", text: JSON.stringify(leftover) })}>
              前の記録を書き出す
            </button>
            <button
              className="btn small"
              type="button"
              style={{ marginLeft: 6, color: "var(--hot)" }}
              onClick={() => {
                clearLocalRecords();
                shell.toast("この端末の前の記録を消しました");
              }}
            >
              この端末から消す
            </button>
          </p>
        )}
        <div className="two">
          <button className="btn" type="button" onClick={() => setData({ mode: "export", text: JSON.stringify(state) })}>
            書き出す
          </button>
          <button className="btn" type="button" onClick={() => setData({ mode: "import", text: "" })}>
            読み込む
          </button>
        </div>
        {data?.mode === "export" && (
          <>
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="exp">この文字をコピーして保管してください</label>
              <textarea id="exp" readOnly value={data.text} onFocus={(e) => e.currentTarget.select()} />
            </div>
            <div className="stack">
              <button className="btn block" type="button" onClick={() => copyText(data.text, (ok) => shell.toast(ok ? "コピーしました" : "コピーできませんでした。長押しで選んでコピーしてください"))}>
                コピーする
              </button>
            </div>
          </>
        )}
        {data?.mode === "import" && (
          <>
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="imp">書き出した文字を貼り付けてください</label>
              <textarea id="imp" value={data.text} onChange={(e) => setData({ mode: "import", text: e.target.value })} />
            </div>
            <div className="stack">
              <button className="btn primary block" type="button" onClick={doImport}>
                読み込む
              </button>
            </div>
          </>
        )}
        <div className="stack">
          <button className="btn block" type="button" onClick={() => setAskReset(true)} style={{ color: "var(--hot)" }}>
            記録をぜんぶ消す
          </button>
          {askReset && (
            <div className="confirm">
              家電・履歴・写真がすべて消えます。家族の画面からも消えます。元に戻せません。
              <div className="two">
                <button className="btn small" type="button" onClick={() => setAskReset(false)}>
                  やめる
                </button>
                <button
                  className="btn small"
                  type="button"
                  style={{ background: "var(--hot)", borderColor: "var(--hot)", color: "#fff" }}
                  onClick={() => {
                    void resetState();
                    setAskReset(false);
                    shell.toast("消しました");
                  }}
                >
                  ぜんぶ消す
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <h2>
          📚 ほかのノート<small>新しいタブで開きます</small>
        </h2>
        <div className="stack">
          {noteApps.map((app) =>
            app.id === "kaden" ? (
              <div key={app.id} className="note" aria-current="page">
                {app.icon} {app.title}（いま開いているノート）
              </div>
            ) : app.url === null ? (
              <div key={app.id} className="note">
                {app.icon} {app.title}（更新予定）
              </div>
            ) : (
              <a key={app.id} className="btn block" href={app.url} target="_blank" rel="noopener noreferrer">
                {app.icon} {app.title}　{app.description} ↗
              </a>
            ),
          )}
        </div>
      </section>

      <section className="card">
        <h2>📣 このアプリについて</h2>
        <Link className="btn block" href="/updates">
          更新履歴
        </Link>
      </section>

      <section className="ura">
        <span className="k">うらメニュー</span>
        <p>
          じつは、このノートは「株式会社{c.name}」の社員名簿でもあります。家電は社員、ブレーカーは会長、そしてあなたが社長です。
        </p>
        <button className="btn block" type="button" onClick={shell.openCompany}>
          🏢 うちの会社をのぞく
        </button>
      </section>
    </main>
  );
}
