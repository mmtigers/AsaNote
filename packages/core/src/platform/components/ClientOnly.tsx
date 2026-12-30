"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const noopSubscribe = () => () => {};

/**
 * children を、端末で動き始めて(ハイドレーションが終わって)から描く。それまでは fallback を出す。
 *
 * 画面はビルド時に静的な HTML になるので、「今日」など端末の時刻で決まるものを最初から描くと、ビルドした日の日付が
 * HTML に残る。別の日に開くと端末の描画と食い違い、React がエラー(#418)を出して画面を描き直す。
 * fallback には、日付など端末ごとに変わる値を入れない。
 */
export function ClientOnly({ fallback = null, children }: { fallback?: ReactNode; children: ReactNode }) {
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return isClient ? children : fallback;
}
