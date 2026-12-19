"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { copyText } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { useAuth } from "@/lib/auth/AuthProvider";
import { parseState, type KadenState } from "@/lib/state";
import { clearLocalRecords, leftoverLocalRecords, resetState, saveState, useKadenState } from "@/lib/store";

// 設定 › データ。書き出す・読み込む・この端末に残った前のバージョンの記録・ぜんぶ消す。
export default function DataSettingsPage() {
  const state = useKadenState();
  const { session, loading } = useAuth();
  return (
    <SettingsPage title="データ" requireLogin signedIn={!!session} loading={loading || !state}>
      {state && <DataBody state={state} />}
    </SettingsPage>
  );
}

function DataBody({ state }: { state: KadenState }) {
  const shell = useShell();
  const [data, setData] = useState<{ mode: "export" | "import"; text: string } | null>(null);
  const [askReset, setAskReset] = useState(false);
  // 引き継がずに端末に残った前のバージョンの記録(docs/SPEC.md §9.5)。最初の描画のときに1回だけ読む。
  const [leftover] = useState(() => leftoverLocalRecords());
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
      <section className="card">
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
  );
}
