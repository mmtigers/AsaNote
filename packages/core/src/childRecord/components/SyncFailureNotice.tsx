"use client";

import { useState } from "react";
import { BottomNotice, useToast } from "../../platform/components/Toast";

// 同期(push/pull)が連続して失敗しているときだけ、画面下部に軽く知らせる。
// オフラインファーストが売りのアプリなので、同期の信頼性が見えることを優先する。
//
// 表示と「今すぐ送る」の途中の状態だけを持つ。失敗中かどうか・未送信の件数・送り直しの処理・閉じたときの処理は、
// アプリごとの同期状態(syncStatus)と同期の処理(sync.ts)から渡す(#547)。
export function SyncFailureNotice({
  failing,
  onDismiss,
  pendingCount,
  onRetry,
}: {
  failing: boolean;
  onDismiss: () => void;
  /** まだ送れていない件数(ヘッダーの「未同期N件」と同じ数)。0 や未定義なら件数は出さない。 */
  pendingCount?: number;
  /** 今すぐ送り直す。同期がうまくいったら true を返す(そのあと failing が false になり、知らせは消える)。 */
  onRetry?: () => Promise<boolean>;
}) {
  const showToast = useToast();
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");
  // 失敗が解けて知らせが消えたら、次に出るときは最初の文から始める。
  const [wasFailing, setWasFailing] = useState(failing);
  if (wasFailing !== failing) {
    setWasFailing(failing);
    if (!failing) setState("idle");
  }
  if (!failing) return null;

  async function retry() {
    if (!onRetry || state === "sending") return;
    setState("sending");
    let ok = false;
    try {
      ok = await onRetry();
    } catch {
      ok = false;
    }
    if (ok) {
      setState("idle");
      showToast("記録を送りました");
    } else {
      setState("failed");
    }
  }

  const count = pendingCount && pendingCount > 0 ? pendingCount : 0;
  const message =
    state === "failed"
      ? "まだ送れませんでした。電波の良い場所で、もう一度「今すぐ送る」を押してください。"
      : onRetry
        ? `${count > 0 ? `${count}件をまだ送れていません。` : "同期がうまくいっていません。"}通信できる場所で「今すぐ送る」を押してください。`
        : "同期がうまくいっていません。電波の良い場所で確認してください。";

  const notice = (fixed: boolean) => (
    <div
      role="status"
      aria-live="polite"
      className={`${fixed ? "fixed bottom-28 left-1/2 z-30 w-[calc(100%-2rem)] -translate-x-1/2" : "pointer-events-auto w-full"} flex max-w-sm flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--bg)] shadow-lg print:hidden`}
    >
      <span className="min-w-0 flex-1 basis-48">⚠️ {message}</span>
      <span className="flex shrink-0 items-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={() => void retry()}
            disabled={state === "sending"}
            className="min-h-9 whitespace-nowrap rounded-full bg-[var(--bg)] px-3 font-semibold text-[var(--ink)] disabled:opacity-70"
          >
            {state === "sending" ? "送っています…" : "今すぐ送る"}
          </button>
        )}
        <button type="button" onClick={onDismiss} className="min-h-9 whitespace-nowrap underline underline-offset-2">
          閉じる
        </button>
      </span>
    </div>
  );

  // トーストと同じ置き場に縦に積み、重ならないようにする(#524)。置き場が無ければ、これまでどおり画面の下に固定する。
  return <BottomNotice fallback={notice(true)}>{notice(false)}</BottomNotice>;
}
