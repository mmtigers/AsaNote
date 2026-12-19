"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { toDateInputValue } from "@note/core/platform/date";
import { exportText } from "@/lib/exportData";
import { useAuth } from "@/lib/auth/AuthProvider";

// 設定 › データ。観たい映画と観た記録・ランキングを JSON で書き出す(コピーまたはファイル)。
export default function DataSettingsPage() {
  const { session, loading } = useAuth();
  const [status, setStatus] = useState<string | null>(null);

  function text() {
    return exportText();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setStatus("コピーしました");
    } catch {
      setStatus("コピーできませんでした。「ファイルに保存」を使ってください");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `eiga-note-${toDateInputValue(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("保存しました");
  }

  return (
    <SettingsPage title="データ" description="観たい映画と観た記録・ランキングを書き出します。" requireLogin signedIn={!!session} loading={loading}>
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copy()} className="rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
            コピーする
          </button>
          <button type="button" onClick={download} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 text-sm font-bold">
            ファイルに保存
          </button>
        </div>
        {status && (
          <p role="status" className="text-xs text-[var(--sub)]">
            {status}
          </p>
        )}
      </section>
    </SettingsPage>
  );
}
