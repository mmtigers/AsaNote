"use client";

import { useEffect } from "react";

// 記録フォームの途中で BottomNav の「ホーム」を押したとき、最初の画面
// (home)まで戻すための通知。
//
// 既にホーム(`/`)にいる状態で同じ `/` へのリンクを押しても Next.js は画面を作り直さず、
// 記録フローのステップ状態がそのまま残ってしまう。BottomNav は layout 側、ステップ状態は
// page 側(useStepNavigation)にあり共通の親コンポーネントが無いため、同一タブ内の window
// イベントで伝える(draft.ts が localStorage の変更を同一タブへ通知しているのと同じ考え方)。
const RECORD_FLOW_RESET_EVENT = "asa-note:record-flow-reset";

/** フォーム側が受け持った(ホームへ戻す・確認を出した)ら true。false なら、リンクの通常の移動に任せる。 */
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
