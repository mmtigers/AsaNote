"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { toDateInputValue } from "@note/core/platform/date";
import { exportText } from "@/lib/exportData";
import { useCookbook } from "@/lib/useCookbook";

// 設定 › データ。レシピ・版・記録を JSON で書き出す(コピーまたはファイル)。写真・スクショそのものは含めない(docs/SPEC.md §5)。
export default function DataSettingsPage() {
  const book = useCookbook();
  const [status, setStatus] = useState<string | null>(null);

  function text() {
    return exportText(book.recipes.filter((r) => !r.virtual), book.logs, book.adults, book.kids);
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
    a.download = `gohan-note-${toDateInputValue(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("保存しました");
  }

  return (
    <SettingsPage title="データ" description="レシピ・版・記録を書き出します。写真とスクショそのものは含みません。" requireLogin signedIn={book.signedIn} loading={book.loading}>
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
