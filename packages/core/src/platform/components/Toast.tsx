"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// 保存・削除・切り替えなどの完了を知らせる、共通のトースト(#524)。
// 各アプリのレイアウトに ToastProvider を1つ置き、画面からは useToast() で出す。
// レイアウトにあるので、保存して前の画面へ戻っても(router.push・history.back)、戻った先で出る。
//
// - 位置: 下のタブの上(bottom-28)。同期の失敗の帯(SyncFailureNotice)は同じ高さの置き場に出し、トーストはその上へ積む(重ならない)。
// - 重なり: トーストはシート・ダイアログより上(z-60。シートの中の操作の知らせも読める)、帯はシートより下(z-30)。
// - 長さ: 約3秒。「元に戻す」などのボタンがあるときは約5秒。
// - 読み上げ: role="status" の領域を常に置き、中の文だけを入れ替える(要素ごと出し入れすると読まれないことがある)。

export const TOAST_DURATION_MS = 3000;
export const TOAST_WITH_ACTION_DURATION_MS = 5000;

export interface ToastOptions {
  /** 「元に戻す」など、知らせの横に置くボタン。押すとトーストは閉じる。 */
  action?: { label: string; onClick: () => void };
  /** 表示する時間(ミリ秒)。既定は3秒、ボタンがあれば5秒。 */
  duration?: number;
}

/** トーストを出し、その知らせの番号を返す(useDismissToast で、その知らせだけを閉じるため)。 */
export type ShowToast = (message: string, options?: ToastOptions) => number;

interface ToastState {
  id: number;
  message: string;
  action?: ToastOptions["action"];
}

interface ToastContextValue {
  show: ShowToast;
  /** 番号の知らせが、まだ出ていれば閉じる(後から出た別の知らせは閉じない)。 */
  dismiss: (id: number) => void;
  /** 同期の失敗の帯などを、トーストと同じ置き場に積むための要素。 */
  noticeSlot: HTMLElement | null;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const noop: ShowToast = () => 0;
const noopDismiss = () => {};

/** トーストを出す関数を返す。ToastProvider の外(単体テストなど)では何もしない。 */
export function useToast(): ShowToast {
  return useContext(ToastContext)?.show ?? noop;
}

/**
 * 出した知らせを閉じる関数を返す。「元に戻す」を押せなくなった(画面を離れて削除を確定した など)ときに、
 * 押しても何も起きないボタンを残さないために使う。
 */
export function useDismissToast(): (id: number) => void {
  return useContext(ToastContext)?.dismiss ?? noopDismiss;
}

/** 画面の下の知らせの置き場(ToastProvider の外では null)。ここへ portal すると、トーストと縦に積まれて重ならない。 */
export function useBottomNoticeSlot(): HTMLElement | null {
  return useContext(ToastContext)?.noticeSlot ?? null;
}

/** 画面の下の置き場へ出す。ToastProvider の外では、その場に描画する(呼び出し側で fixed にしておく)。 */
export function BottomNotice({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const slot = useBottomNoticeSlot();
  return slot ? createPortal(children, slot) : <>{fallback}</>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [noticeSlot, setNoticeSlot] = useState<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const show = useCallback<ShowToast>((message, options = {}) => {
    seq.current += 1;
    setToast({ id: seq.current, message, action: options.action });
    if (timer.current) clearTimeout(timer.current);
    const duration = options.duration ?? (options.action ? TOAST_WITH_ACTION_DURATION_MS : TOAST_DURATION_MS);
    timer.current = setTimeout(() => setToast(null), duration);
    return seq.current;
  }, []);

  const dismiss = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const value = useMemo(() => ({ show, dismiss, noticeSlot }), [show, dismiss, noticeSlot]);

  // 同期の失敗の帯の高さだけ、トーストを上へずらす(縦に積んで重ならないように)。
  const [noticeHeight, setNoticeHeight] = useState(0);
  useEffect(() => {
    if (!noticeSlot || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setNoticeHeight(noticeSlot.offsetHeight));
    observer.observe(noticeSlot);
    return () => observer.disconnect();
  }, [noticeSlot]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* 帯は画面の下に固定し、シート・ダイアログ(z-50)より下に置く(確認のボタンを隠さないように)。 */}
      <div ref={setNoticeSlot} className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex flex-col items-center gap-2 px-4 print:hidden" />
      {/* トーストはシートの上でも読めるよう、シート・ダイアログより上に出す(押せる所は塞がない)。 */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4 print:hidden"
        style={{ bottom: noticeHeight > 0 ? `calc(7rem + ${noticeHeight + 8}px)` : "7rem" }}
      >
        {toast && (
          // id を key にして、同じ文が続いても読み上げ直されるようにする。
          <p
            key={toast.id}
            className="pointer-events-auto flex max-w-sm items-center gap-3 rounded-full bg-[var(--ink)] px-5 py-2.5 text-sm font-medium text-[var(--bg)] shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  const action = toast.action;
                  setToast(null);
                  action?.onClick();
                }}
                className="shrink-0 whitespace-nowrap font-bold underline underline-offset-2"
              >
                {toast.action.label}
              </button>
            )}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  );
}
