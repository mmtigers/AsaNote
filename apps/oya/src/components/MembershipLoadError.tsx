"use client";

import { useState } from "react";
import { describeServerError } from "@/lib/errors";

export const MEMBERSHIP_LOAD_FAILED = "家族の情報を読み込めませんでした。電波の良いところで、もう一度読み込んでください。";

/**
 * 家族の情報(所属と役割)を読み込めなかったときの案内と「もう一度読み込む」(#571)。
 * ホーム・記録・閲覧・家族・写真の画面で同じ部品を使う。読み込めなかっただけの人に「親だけ」「未参加」などの
 * 誤った案内を出さないため、所属の状態が error のときは、各画面がこれを出す。
 * notice を渡すと、その文を出す(記録の画面で、前回の控えで入力を続けるときなど)。
 */
export function MembershipLoadError({
  error,
  onRetry,
  notice,
}: {
  error: unknown;
  onRetry: () => Promise<void>;
  notice?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <p role="alert" className="rounded-2xl bg-[var(--danger-soft)] px-4 py-5 text-base leading-relaxed text-[var(--danger)]">
        {notice ?? describeServerError(error, MEMBERSHIP_LOAD_FAILED, { network: MEMBERSHIP_LOAD_FAILED })}
      </p>
      <button
        type="button"
        onClick={() => void retry()}
        disabled={busy}
        className="min-h-12 rounded-full bg-[var(--accent-strong)] py-4 text-lg font-bold text-[var(--accent-ink)] disabled:opacity-60"
      >
        {busy ? "読み込み中..." : "もう一度読み込む"}
      </button>
    </section>
  );
}
