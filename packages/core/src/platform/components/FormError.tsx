"use client";

// 保存・入力の失敗を、押したボタンや該当の欄のすぐ近くに出す部品(#515)。
//
// - ActionError: 下に固定した保存ボタンなどの直上に置く、1行の要約(通信の失敗など)。画面のどこまで下へ進んでいても見える。
// - FieldError: 足りない欄・おかしい欄のすぐ下に置く理由。`focusField` で、その欄へ画面を動かしてフォーカスを移す。
// どちらも role="alert" で、出たときに読み上げる。色はエラー帯の共通の色(--danger-soft / --danger)。

export function ActionError({ message, className = "" }: { message: string | null | undefined; className?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className={`rounded-xl bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)] ${className}`}>
      {message}
    </p>
  );
}

export function FieldError({ id, message }: { id?: string; message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-[13px] font-medium text-[var(--danger)]">
      {message}
    </p>
  );
}

/**
 * id の欄へ画面を動かし、フォーカスを移す。欄そのものがフォーカスできなければ、中の最初の入力・ボタンへ。
 * (固定のヘッダー・ボタンに隠れないよう、画面の真ん中へ寄せる。)
 */
export function focusField(id: string): void {
  if (typeof document === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView?.({ block: "center", behavior: "smooth" });
  const target = el.matches("input, select, textarea, button") ? el : el.querySelector<HTMLElement>("input, select, textarea, button");
  (target ?? el).focus({ preventScroll: true });
}
