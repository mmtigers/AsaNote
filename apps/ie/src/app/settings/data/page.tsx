"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { exportText } from "@/lib/exportData";
import { useIe } from "@/lib/useIe";

// 設定 › データ。毎年のこと・チェック・メモを JSON で書き出す(コピーまたはファイル)。
export default function DataSettingsPage() {
  const ie = useIe();
  const [status, setStatus] = useState<string | null>(null);

  function text() {
    return exportText(ie.items, ie.now.year);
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
    a.download = `ie-note-${ie.now.today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("保存しました");
  }

  return (
    <SettingsPage title="データ" description="毎年のこと・チェック・メモを書き出します。" requireLogin signedIn={ie.signedIn} loading={ie.loading}>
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
