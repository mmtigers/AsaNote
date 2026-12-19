"use client";

import { OFFLINE_BAND, OFFLINE_UNAVAILABLE, useOffline } from "@/lib/offlineState";

/** 通信できず、前に読めた内容を出しているあいだ、画面の上に出す帯(SPEC §11 Y56)。「読み直す」で読み込みをやり直す。 */
export function OfflineBand({ onRetry }: { onRetry: () => void }) {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-2)] px-4 py-2.5 text-[13px] text-[var(--sub)]">
      <span>{OFFLINE_BAND}</span>
      <button type="button" onClick={onRetry} className="flex-none rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-bold">
        読み直す
      </button>
    </div>
  );
}

/** 追加・編集・「叶った」の画面の代わりに出す。通信できないあいだは、書き込む画面は使えない(§11 Y59)。 */
export function OfflineUnavailable({ backHref }: { backHref: string }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      <p role="status" className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm leading-relaxed text-[var(--sub)]">
        {OFFLINE_UNAVAILABLE}
      </p>
      <a href={backHref} className="self-center rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
        もどる
      </a>
    </main>
  );
}
