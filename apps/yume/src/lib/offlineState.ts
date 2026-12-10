"use client";

import { useSyncExternalStore } from "react";

// いま「通信できず、控えを出している」かどうか(SPEC §11 Y56・Y59)。
// 下のタブ・詳細・コメントなど、離れた場所の画面が同じ印を見られるよう、小さな共有の箱に置く。

let offline = false;
const listeners = new Set<() => void>();

export function setOffline(value: boolean): void {
  if (offline === value) return;
  offline = value;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 控えを出しているあいだ true。 */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, () => offline, () => false);
}

export const OFFLINE_BAND = "通信できないため、前に読めた内容を出しています";
export const OFFLINE_UNAVAILABLE = "通信できないため、いまは使えません";

/**
 * 端末がオフラインだと分かっているときは、通信の再試行を待たず、すぐ失敗にして控えを出す(Y56)。
 * (通信の部品は、失敗しても数秒、再試行する。)
 */
export function assertOnline(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new TypeError("offline");
}
