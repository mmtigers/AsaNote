"use client";

import { useEffect } from "react";

// 下部ナビの「ホーム」を、既にホームルートにいる状態で押したときに、記録フォームを
// 閉じてホームへ戻すための通知。ルートが変わらないため画面が作り直されず、そのままでは
// フォームが残ってしまう。
const RECORD_FLOW_RESET_EVENT = "yoru-note:record-flow-reset";

/** フォーム側が受け持った(ホームへ戻す)ら true。false なら、リンクの通常の移動に任せる。 */
export function requestRecordFlowReset(): boolean {
  return !window.dispatchEvent(new Event(RECORD_FLOW_RESET_EVENT, { cancelable: true }));
}

// onReset は、受け持ったら true を返す。呼び出し側で useCallback しておくこと(毎レンダー変わると購読し直しになる)。
export function useRecordFlowResetListener(onReset: () => boolean): void {
  useEffect(() => {
    const listener = (e: Event) => {
      if (onReset()) e.preventDefault();
    };
    window.addEventListener(RECORD_FLOW_RESET_EVENT, listener);
    return () => window.removeEventListener(RECORD_FLOW_RESET_EVENT, listener);
  }, [onReset]);
}
