"use client";

import { useSyncExternalStore } from "react";

// 端末が通信できる状態か(navigator.onLine と online / offline イベント。#647)。
// 入力を始める前に「いま通信できません」を帯で知らせるために使う。保存ボタンは押せるままにし、
// 押したときの失敗の文は今までどおり出す(入力を捨てない)。

function subscribe(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/** 通信できる状態なら true。SSR・最初の描画では true(帯を出さない)。 */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
