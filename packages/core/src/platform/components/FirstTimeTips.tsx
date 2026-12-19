"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createLocalStorageStore, type LocalStorageStore } from "../localStorageStore";

// 初めて使う人向けの、閉じられる短い説明カード(#543)。
// 「閉じる」を押すと localStorage に残し、再読み込みしても二度と出さない。
// サーバーでの描画と、ハイドレーションの間は出さない(閉じた人の画面で一瞬出てしまわないように)。

const stores = new Map<string, LocalStorageStore>();
function storeFor(storageKey: string): LocalStorageStore {
  let store = stores.get(storageKey);
  if (!store) {
    store = createLocalStorageStore(storageKey, `note:first-time-tips:${storageKey}`);
    stores.set(storageKey, store);
  }
  return store;
}

const noopSubscribe = () => () => {};

export function FirstTimeTips({
  storageKey,
  title = "はじめての方へ",
  tips,
  className = "",
}: {
  /** 閉じたことを覚えておく localStorage のキー(アプリごとに別にする)。 */
  storageKey: string;
  title?: string;
  /** 説明の行(3行ほど)。 */
  tips: readonly ReactNode[];
  className?: string;
}) {
  const store = storeFor(storageKey);
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const dismissed = store.use();
  if (!isClient || dismissed !== null) return null;

  return (
    <section
      aria-label={title}
      className={`rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[var(--ink)] ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold">{title}</h2>
        <button
          type="button"
          aria-label="説明を閉じる"
          onClick={() => store.set(new Date().toISOString())}
          className="-mr-2 min-h-11 shrink-0 px-2 text-[13px] font-semibold text-[var(--accent-text)] underline underline-offset-2"
        >
          閉じる
        </button>
      </div>
      <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5 text-[13px] leading-relaxed">
        {tips.map((tip, i) => (
          <li key={i}>{tip}</li>
        ))}
      </ol>
    </section>
  );
}
