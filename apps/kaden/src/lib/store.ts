"use client";

import { useMemo, useSyncExternalStore } from "react";
import { createLocalStorageStore } from "@note/core/platform/localStorageStore";
import { APP_ID } from "./appConfig";
import { noon } from "./dates";
import { parseState, sampleState, type KadenState } from "./state";

// 端末に1つの JSON で保存する(docs/SPEC.md §9.3)。
// **キーとイベント名は公開後に変えない**(保存済みの記録が読めなくなる。appStorageKeys.test.ts で固定)。
export const STATE_KEY = `${APP_ID}:state`;
export const STATE_EVENT = `${APP_ID}:state-changed`;
/** 1ファイルのプロトタイプ(docs/mock.html の旧版)が使っていたキー。同じ端末で開いたときだけ引き継ぐ。 */
const LEGACY_KEYS = ["kaden-note-v1", "kaden-jinji-v1"];

const store = createLocalStorageStore(STATE_KEY, STATE_EVENT, { crossTab: true });

let sampleCache: { day: string; state: KadenState } | null = null;

/** 保存が無い・壊れているときの見本。同じ日のあいだは同じもの(ID が描画のたびに変わらないように)。 */
function sampleFor(today: Date): KadenState {
  const day = today.toDateString();
  if (!sampleCache || sampleCache.day !== day) sampleCache = { day, state: sampleState(today) };
  return sampleCache.state;
}

function readLegacy(): KadenState | null {
  for (const key of LEGACY_KEYS) {
    try {
      const s = parseState(window.localStorage.getItem(key));
      if (s) return s;
    } catch {
      // 読めない環境では何もしない
    }
  }
  return null;
}

/** 今の状態。SSR とハイドレーション中は null(画面は読み込み中を出す)。 */
export function useKadenState(): KadenState | null {
  const raw = store.use();
  const hydrated = useHydrated();
  return useMemo(() => {
    // 保存が無いときの見本は端末の日付で作るので、ハイドレーションが終わるまでは出さない(サーバーの描画と合わせる)。
    if (!hydrated) return null;
    return parseState(raw) ?? readLegacy() ?? sampleFor(noon(new Date()));
  }, [raw, hydrated]);
}

const noopSubscribe = () => () => {};

/** サーバーの描画とハイドレーション中は false、その後は true。 */
function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function currentState(): KadenState {
  return parseState(store.get()) ?? readLegacy() ?? sampleFor(noon(new Date()));
}

export function saveState(s: KadenState): void {
  store.set(JSON.stringify(s));
}

export function updateState(fn: (s: KadenState) => KadenState): KadenState {
  const next = fn(currentState());
  saveState(next);
  return next;
}

/** 記録をぜんぶ消して、見本の家に戻す。 */
export function resetState(): void {
  for (const key of LEGACY_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // 消せない環境では、新しいキーだけ消す
    }
  }
  sampleCache = null;
  store.set(null);
}
