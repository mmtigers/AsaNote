"use client";

import { useEffect, useState } from "react";
import { toDateInputValue } from "./date";

// 「今日」(端末のローカル時刻の "YYYY-MM-DD")を返し、日付が変わったら更新するフック(#488)。
// 画面を開いた時点の値を useState に持ち続けると、PWA を開いたまま日付をまたいだとき、
// 今日を「未来の日付」として拒否したり、前日に記録したりする。
// 更新するのは、次の 0 時(ローカル)のタイマーと、アプリに戻ったとき(visibilitychange・focus)。
// バックグラウンドではタイマーが止まる・遅れることがあるため、戻ったときにも読み直す。
// 基準は docs/MONOREPO.md「日付と『今日』の基準」(おやノートの JST 固定には使わない)。

/** now から、次のローカルの 0 時までのミリ秒(夏時間のある地域でも、暦の翌日の 0 時を指す)。 */
export function msUntilNextLocalMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

export function useToday(): string {
  const [today, setToday] = useState(() => toDateInputValue(new Date()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (now: Date) => {
      if (timer !== undefined) clearTimeout(timer);
      // タイマーが少し早く来ても、読み直した時点でまだ同じ日なら、残りの時間で掛け直す。
      timer = setTimeout(refresh, msUntilNextLocalMidnight(now));
    };
    const refresh = () => {
      const now = new Date();
      // 同じ値なら React は描き直さない。
      setToday(toDateInputValue(now));
      schedule(now);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };

    // 初めの描画から effect までの間に日付が変わることもあるので、掛けるときにも合わせる。
    refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return today;
}
