"use client";

import { useOnline } from "../useOnline";

// 通信できないとき、入力を始める前に画面の上に出す中立の帯(#647)。エラー色にはしない。
// ゆめノートの OfflineBand(控えを出しているあいだの帯)も、この見た目を使う。

export const OFFLINE_NOTICE_MESSAGE = "いま通信できません。つながるまで、保存はできません";

/** 帯そのもの。出すかどうかは呼び出し側が決める(ゆめは控えを出しているあいだ)。 */
export function OfflineBand({
  message = OFFLINE_NOTICE_MESSAGE,
  onRetry,
  retryLabel = "もう一度読み込む",
}: {
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-2)] px-4 py-2.5 text-[13px] text-[var(--sub)]">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 flex-none rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold">
          {retryLabel}
        </button>
      )}
    </div>
  );
}

/** 端末がオフラインのあいだだけ、画面の上に帯を出す。通信が戻ると消える。 */
export function OfflineNotice({ message }: { message?: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-3">
      <OfflineBand message={message} />
    </div>
  );
}
