"use client";

import { useState } from "react";
import { describeErrorForUser } from "../../platform/errors";
import type { RecordCounts } from "../cloudSync";

/** 結果の文。件数が同じで、送れていないものも無いときだけ「そろっています」とする。 */
export function recordCountMessage({ local, cloud, unsent }: RecordCounts): string {
  const counts = `この端末 ${local}件・クラウド ${cloud}件。`;
  if (unsent > 0) return `${counts}まだ送れていない変更が${unsent}件あります。通信できる場所で、もう一度確かめてください。`;
  if (local !== cloud) return `${counts}そろっていません。少し待ってから、もう一度確かめてください。`;
  return `${counts}そろっています。`;
}

// 設定 › アカウントに置く、端末とクラウドの記録の件数の突き合わせ(#715)。押したときだけ数える。
export function RecordCountCheck({ check }: { check: () => Promise<RecordCounts> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function run() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(recordCountMessage(await check()));
    } catch (error) {
      setResult(describeErrorForUser(error, "確かめられませんでした"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 border-t border-[var(--line)] pt-2 text-xs text-[var(--sub)]">
      <button type="button" onClick={() => void run()} disabled={busy} className="min-h-11 self-start underline underline-offset-2 disabled:opacity-60">
        {busy ? "確かめています…" : "クラウドの記録とそろっているか確かめる"}
      </button>
      <p role="status" className={result ? "" : "sr-only"}>
        {result}
      </p>
    </div>
  );
}
