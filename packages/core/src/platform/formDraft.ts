"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// 記録・編集のフォームの下書き(#514)。端末の「戻る」は Next.js のルーターでは止められないため、
// 入力が変わっている間は端末(localStorage)に残し、次にその画面を開いたときに続きから再開できるようにする。
// 写真などのファイルは残せない(文字と選んだ値だけ)。保存・「捨てる」で消す。
//
// 読み書きできない環境(プライベートブラウジングなど)では、下書きは残らない(入力自体は続けられる)。

export interface FormDraft<T> {
  value: T;
  /** 残した時刻(ISO)。 */
  savedAt: string;
}

export function loadFormDraft<T>(key: string, isValid: (value: unknown) => value is T): FormDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value?: unknown; savedAt?: unknown };
    if (typeof parsed?.savedAt !== "string" || !isValid(parsed.value)) return null;
    return { value: parsed.value, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

export function saveFormDraft<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ value, savedAt: new Date().toISOString() }));
  } catch {
    // 書けなければあきらめる
  }
}

export function clearFormDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 同上
  }
}

/** 下書きの知らせに出す時刻(例「12/18 21:05」)。 */
export function formatDraftTime(savedAt: string): string {
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export interface UseFormDraftOptions<T> {
  /** 入力が初期状態から変わっているか。変わっている間だけ残す(戻したら消す)。 */
  dirty: boolean;
  isValid: (value: unknown) => value is T;
  /** 開いたときに下書きがあれば呼ぶ(フォームへ戻す)。 */
  onRestore: (value: T) => void;
}

/**
 * フォームの下書きを残し、次に開いたときに戻す(#514)。`key` が null の間は何もしない(読み込み中など)。
 * 戻したときは `restored` が true になる(DraftResumeNotice で知らせ、「捨てる」なら `discard` を呼ぶ)。
 * 保存できたら `clear` を呼ぶ。
 */
export function useFormDraft<T>(key: string | null, value: T, { dirty, isValid, onRestore }: UseFormDraftOptions<T>) {
  const [restored, setRestored] = useState(false);
  const restoredKey = useRef<string | null>(null);
  // 戻した直後の描画では、まだフォームに戻した値が入っていないので、残す・消すをしない。
  const justRestored = useRef(false);
  const onRestoreRef = useRef(onRestore);
  const isValidRef = useRef(isValid);
  useEffect(() => {
    onRestoreRef.current = onRestore;
    isValidRef.current = isValid;
  });

  // 開いたとき(key が決まったとき)に1度だけ戻す。
  useEffect(() => {
    if (!key || restoredKey.current === key) return;
    restoredKey.current = key;
    const draft = loadFormDraft(key, isValidRef.current);
    if (!draft) return;
    justRestored.current = true;
    onRestoreRef.current(draft.value);
    setRestored(true);
  }, [key]);

  // 入力が変わっている間は残し、初期状態に戻ったら消す。
  useEffect(() => {
    if (!key || restoredKey.current !== key) return;
    if (justRestored.current) {
      justRestored.current = false;
      return;
    }
    if (dirty) saveFormDraft(key, value);
    else clearFormDraft(key);
  }, [key, value, dirty]);

  const clear = useCallback(() => {
    if (key) clearFormDraft(key);
    setRestored(false);
  }, [key]);

  return { restored, clear };
}
