"use client";

import { useCallback, useSyncExternalStore } from "react";
import { reportHandledError } from "./clientErrors";

/**
 * 一覧の絞り込み・並びのような「その画面で選んだ条件」を、sessionStorage に1つの文字列で持つ(#550)。
 *
 * 一覧 → 詳細 → 戻る で画面が作り直されても、選んでいた条件で一覧を出すため。sessionStorage を選んだ理由と振る舞い:
 * - 同じタブの中では、戻る・再読み込みでも残る(タブを閉じると消える)。新しいタブ・ホーム画面から開き直したときは初期値から。
 * - URL のクエリに入れないので、共有したリンクや「ホーム」のタブに条件が付いて回らない(URL が汚れない)。
 * - 下のタブで「ホーム」を押し直しても、条件はそのまま(戻る操作と同じ扱い。消したいときは画面で選び直す)。
 *
 * 読めない・書けない環境(プライベートブラウジングなど)では、このページを開いている間だけ覚える(再読み込みで初期値に戻る)。
 * SSR・最初の描画では null(= 初期値)を返し、端末で読み直す(useSyncExternalStore の getServerSnapshot)。
 */
const CHANGED_EVENT = "note:session-state-changed";

// sessionStorage が使えないときの控え(このページを開いている間だけ覚える)。
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch (error) {
    reportHandledError("storage/unavailable", error, { op: "session-get" });
    return memory.get(key) ?? null;
  }
}

/** 保存する。null ならキーごと消す(初期値に戻したとき)。書けなくても throw しない。 */
export function writeSessionValue(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch (error) {
    if (value !== null) memory.set(key, value);
    reportHandledError("storage/unavailable", error, { op: "session-set" });
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGED_EVENT, callback);
  return () => window.removeEventListener(CHANGED_EVENT, callback);
}

/**
 * sessionStorage に覚えた値。覚えていない・正しくない値(版が変わって選べなくなったものなど)なら null。
 * 初期値は呼び出し側で `?? 初期値` として決める。
 */
export function useSessionValue<T extends string>(key: string, isValid: (value: string) => value is T): [T | null, (value: T | null) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const set = useCallback((value: T | null) => writeSessionValue(key, value), [key]);
  return [raw !== null && isValid(raw) ? raw : null, set];
}
