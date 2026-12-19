"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { toDateInputValue } from "@note/core/platform/date";
import { exportText } from "@/lib/exportData";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useEiga } from "@/lib/EigaProvider";

// 設定 › データ。観たい映画と観た記録・ランキングを JSON で書き出す(コピーまたはファイル。#603)。
// 読み込み中・読み込みに失敗したときは、空の控えを「保存しました」と出さないよう、書き出せなくする。
export default function DataSettingsPage() {
  const { session, loading } = useAuth();
  const { ready, loadFailed, data, children, userId } = useEiga();
  const [status, setStatus] = useState<string | null>(null);
  const blocked = !ready ? "読み込んでいます。終わると書き出せます。" : loadFailed || !userId ? "読み込めなかったため書き出せません。もう一度開いてください。" : null;

  function text() {
    return exportText(data, children, userId ?? "");
  }

  async function copy() {
    if (blocked) return;
    try {
      await navigator.clipboard.writeText(text());
      setStatus("コピーしました");
    } catch {
      setStatus("コピーできませんでした。「ファイルに保存」を使ってください");
    }
  }

  function download() {
    if (blocked) return;
    const url = URL.createObjectURL(new Blob([text()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `eiga-note-${toDateInputValue(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("保存しました");
  }

  return (
    <SettingsPage title="データ" description="自分が足した映画と、観た記録・ランキングを書き出します。" requireLogin signedIn={!!session} loading={loading}>
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!blocked} onClick={() => void copy()} className="min-h-11 rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50">
            コピーする
          </button>
          <button type="button" disabled={!!blocked} onClick={download} className="min-h-11 rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 text-sm font-bold disabled:opacity-50">
            ファイルに保存
          </button>
        </div>
        {blocked ? (
          <p role={loadFailed ? "alert" : "status"} className={loadFailed ? "text-sm text-[var(--danger)]" : "text-xs text-[var(--sub)]"}>
            {blocked}
          </p>
        ) : (
          status && (
            <p role="status" className="text-xs text-[var(--sub)]">
              {status}
            </p>
          )
        )}
      </section>
    </SettingsPage>
  );
}
