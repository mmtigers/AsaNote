"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

// 入力途中の内容を、確認なしに捨てない仕組み(#514)。
//
// - `useUnsavedChangesGuard(dirty)` の `confirmLeave(leave)` で、画面を離れる操作(「← もどる」「やめる」・シートを閉じる など)を包む。
//   入力が変わっている(dirty)ときだけ、確認(DiscardChangesDialog)を出す。変えていなければ、そのまま離れる。
// - 下のタブ(BottomNav)など、画面の外にあるリンクは `requestLeave` で、いま開いている確認に聞く(モジュールに1つだけ持つ)。
//   Next.js の Link は `onNavigate` で移動を止められる(node_modules/next/dist/docs の link.md)。
// - 再読み込み・タブを閉じる操作には、ブラウザの確認(beforeunload)を出す。
// - 端末の「戻る」(popstate)は、Next.js のルーターでは止められない。毎日使う記録は、下書きを残して続きから再開する
//   (useFormDraft・各アプリの下書き)。自分で履歴を積む全画面(えいがノートの FullPage など)は、その部品が積み直して確認を出す。
//
// 確認の文言とボタンの並び(「入力を続ける」が既定のフォーカス、「捨てる」が危険の色)は、全アプリでこの部品にそろえる。

export const DISCARD_TITLE = "入力中の内容を捨てますか?";
export const DISCARD_MESSAGE = "保存していない入力は消えます。";
export const DISCARD_CONFIRM_LABEL = "捨てる";
export const DISCARD_CANCEL_LABEL = "入力を続ける";

export function DiscardChangesDialog({
  open,
  message = DISCARD_MESSAGE,
  size,
  onDiscard,
  onCancel,
}: {
  open: boolean;
  message?: string;
  size?: "sm" | "base";
  onDiscard: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={DISCARD_TITLE}
      message={message}
      confirmLabel={DISCARD_CONFIRM_LABEL}
      cancelLabel={DISCARD_CANCEL_LABEL}
      tone="danger"
      size={size}
      onConfirm={onDiscard}
      onCancel={onCancel}
    />
  );
}

// いま入力途中の画面(あとから開いたものが上)。画面の外のリンク(下のタブ)は、いちばん上に聞く。
type Guard = { id: symbol; ask: (leave: () => void) => void };
const guards: Guard[] = [];

/** 入力途中の画面があるか。 */
export function hasUnsavedChanges(): boolean {
  return guards.length > 0;
}

let bypass = false;

/**
 * 画面の外の操作(下のタブなど)から離れるとき。入力途中の画面があれば確認を出して true を返し、
 * 「捨てる」を選んだら `leave` を呼ぶ。無ければ false を返す(呼び出し側がそのまま移る)。
 */
export function requestLeave(leave: () => void): boolean {
  const top = guards[guards.length - 1];
  if (!top || bypass) return false;
  top.ask(leave);
  return true;
}

/** 「捨てる」を選んだあと、確かめずに離れる(`run` の中で requestLeave は false を返す)。 */
export function leaveWithoutAsking(run: () => void): void {
  bypass = true;
  try {
    run();
  } finally {
    bypass = false;
  }
}

/**
 * Link の onNavigate に渡す。入力途中の画面があれば移動を止めて確かめ、「捨てる」なら同じリンクをもう一度押して移る
 * (replace・scroll など、Link の移り方をそのまま使う)。
 */
export function guardLinkNavigate(event: { preventDefault: () => void; currentTarget?: unknown }, anchor: HTMLAnchorElement | null): void {
  if (requestLeave(() => leaveWithoutAsking(() => anchor?.click()))) event.preventDefault();
}

export interface UnsavedChangesGuard {
  /** 離れる操作を包む。入力が変わっていれば確認を出し、「捨てる」なら `leave` を呼ぶ。 */
  confirmLeave: (leave: () => void) => void;
  /** 画面に置く確認のダイアログ。 */
  dialog: ReactElement;
}

export function useUnsavedChangesGuard(
  dirty: boolean,
  { message, size, warnOnUnload = true }: { message?: string; size?: "sm" | "base"; warnOnUnload?: boolean } = {}
): UnsavedChangesGuard {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  });

  const ask = useCallback((leave: () => void) => setPending(() => leave), []);

  const confirmLeave = useCallback(
    (leave: () => void) => {
      if (dirtyRef.current) ask(leave);
      else leave();
    },
    [ask]
  );

  // 入力途中の間だけ、画面の外のリンク(下のタブ)からの問い合わせを受ける。
  useEffect(() => {
    if (!dirty) return;
    const entry: Guard = { id: Symbol("guard"), ask };
    guards.push(entry);
    return () => {
      const index = guards.findIndex((g) => g.id === entry.id);
      if (index >= 0) guards.splice(index, 1);
    };
  }, [dirty, ask]);

  // 再読み込み・タブを閉じるときは、ブラウザの確認を出す(文言はブラウザが決める)。
  useEffect(() => {
    if (!dirty || !warnOnUnload) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // 古いブラウザは returnValue を見る。
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, warnOnUnload]);

  const dialog = useMemo(
    () => (
      <DiscardChangesDialog
        open={pending !== null}
        message={message}
        size={size}
        onDiscard={() => {
          const leave = pending;
          setPending(null);
          leave?.();
        }}
        onCancel={() => setPending(null)}
      />
    ),
    [pending, message, size]
  );

  return { confirmLeave, dialog };
}

/**
 * 入力途中の下書きがあることの知らせ(#514)。端末の「戻る」などで離れたときに残した下書きを、続きから再開できるようにする。
 * 「捨てる」は、ほかの画面と同じ確認(DiscardChangesDialog)を出してから捨てる。
 * `onResume` を渡すと「続ける」を出す(ホームから記録へ戻るとき)。渡さなければ、すでに戻した内容の知らせだけ。
 */
export function DraftResumeNotice({ message, onResume, onDiscard }: { message: string; onResume?: () => void; onDiscard: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--ink)]">
      <span className="min-w-0 flex-1">{message}</span>
      <span className="flex flex-none gap-2">
        <button type="button" onClick={() => setAsking(true)} className="min-h-11 rounded-full bg-[var(--surface-2)] px-4 text-sm font-semibold text-[var(--ink)]">
          {DISCARD_CONFIRM_LABEL}
        </button>
        {onResume && (
          <button type="button" onClick={onResume} className="min-h-11 rounded-full bg-[var(--accent-strong)] px-4 text-sm font-bold text-[var(--accent-ink)]">
            続ける
          </button>
        )}
      </span>
      <DiscardChangesDialog
        open={asking}
        message="入力途中の下書きを消します。"
        onDiscard={() => {
          setAsking(false);
          onDiscard();
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
