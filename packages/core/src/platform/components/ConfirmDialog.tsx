"use client";

import { useId, useRef } from "react";
import { Dialog } from "./Dialog";

export type ConfirmTone = "danger" | "primary";

export interface ConfirmDialogProps {
  open: boolean;
  /** 短い見出し(例「記録を削除しますか」)。ダイアログの名前として読まれる。 */
  title: string;
  /** 本文。何が起きるか・戻せるかを書く。ダイアログの説明として読まれる。 */
  message: string;
  /** 確定ボタンの文言(必須。付け忘れて「削除する」と出ないように既定値を持たない)。 */
  confirmLabel: string;
  cancelLabel?: string;
  /**
   * 確定ボタンの見た目。`danger` は元に戻せない操作(削除・消してログアウト など)だけに使う。
   * ゴミ箱に入れる・作り直す・戻す など、あとで取り返せる操作は `primary`。
   */
  tone: ConfirmTone;
  /** 文字とボタンの大きさ。高齢の利用者向けのおやノートは `base`(16px 以上・高さ 48px 以上)。 */
  size?: "sm" | "base";
  onConfirm: () => void;
  onCancel: () => void;
}

const CONFIRM_TONE: Record<ConfirmTone, string> = {
  danger: "bg-[var(--danger)] text-[var(--danger-ink)]",
  primary: "bg-[var(--accent-strong)] text-[var(--accent-ink)]",
};

const SIZE = {
  sm: { title: "text-base", body: "text-sm", button: "min-h-11 py-3 text-sm" },
  base: { title: "text-lg", body: "text-base", button: "min-h-12 py-3 text-base" },
} as const;

// window.confirm()の代替。ネイティブダイアログはアプリのUIから浮いて見えスタイル制御も
// できないため、カスタムモーダルに統一する。フォーカスの扱いは共通の土台(Dialog)に任せる。
export function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel = "キャンセル", tone, size = "sm", onConfirm, onCancel }: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const s = SIZE[size];

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      role="alertdialog"
      labelledBy={titleId}
      describedBy={messageId}
      // 誤って確定しないよう、安全側のキャンセルに初期フォーカスを置く(#158)。
      initialFocusRef={cancelRef}
      overlayClassName="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
      className="mx-4 mb-24 w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 sm:mb-0"
    >
      <h2 id={titleId} className={`${s.title} font-bold text-[var(--ink)]`}>
        {title}
      </h2>
      <p id={messageId} className={`mt-2 ${s.body} text-[var(--ink)]`}>
        {message}
      </p>
      <div className="mt-4 flex gap-3">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className={`flex-1 rounded-full bg-[var(--surface-2)] ${s.button} font-semibold text-[var(--ink)] focus:ring-2 focus:ring-[var(--accent)]`}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          data-tone={tone}
          className={`flex-1 rounded-full ${CONFIRM_TONE[tone]} ${s.button} font-semibold focus:ring-2 focus:ring-[var(--accent)]`}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
