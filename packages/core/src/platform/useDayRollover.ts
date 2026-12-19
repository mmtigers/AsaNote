"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useToday } from "./useToday";

// 開いたまま日付が変わったときに、画面の「今日」以外の値(選択中の日付・期間の終わり)を
// どう動かすかをまとめる(#551)。今日そのものは useToday(#488・PR #511)が更新する。
// useToday は変えずに、ここで包む(PR #511 とぶつからないように)。
//
// 決め方:
// - 選択中の日付が「前の今日」だった(= 今日を見ていた)なら、新しい今日へ移す。
// - ただし入力途中なら勝手に動かさず、今日へ移すかを利用者に選んでもらう。
// - 前の今日と違う日を選んでいた(カレンダー・編集リンクで過去の日を選んだ)なら、動かさない。

export type DayRolloverDecision = "follow" | "ask" | "keep";

/** 日付が変わったとき、選択中の日付をどうするか。 */
export function decideDayRollover({
  selectedDate,
  previousToday,
  editing,
}: {
  selectedDate: string | null;
  previousToday: string;
  editing: boolean;
}): DayRolloverDecision {
  if (selectedDate !== previousToday) return "keep";
  return editing ? "ask" : "follow";
}

/** today が変わるたびに onChange(前の今日, 新しい今日) を呼ぶ。初めの描画では呼ばない。 */
export function useOnDayChange(today: string, onChange: (previousToday: string, nextToday: string) => void): void {
  const previousRef = useRef(today);
  const callbackRef = useRef(onChange);
  useEffect(() => {
    callbackRef.current = onChange;
  });
  useEffect(() => {
    const previous = previousRef.current;
    if (previous === today) return;
    previousRef.current = today;
    callbackRef.current(previous, today);
  }, [today]);
}

/**
 * 「今日」を初期値にした日付の入力(書き出しの期間の終わり・試したことの開始日など)。
 * 利用者が変えていない(= 前の今日のまま)なら、日付が変わったときに新しい今日へ合わせる。
 * 利用者が別の日に変えていたら、そのままにする。
 */
export function useDateFollowingToday(today: string): [string, Dispatch<SetStateAction<string>>] {
  const [value, setValue] = useState(today);
  const [seenToday, setSeenToday] = useState(today);
  // 描画中に前の値と比べて合わせる(React の「props の変化に合わせて state を変える」書き方)。
  if (seenToday !== today) {
    setSeenToday(today);
    if (value === seenToday) setValue(today);
  }
  return [value, setValue];
}

/**
 * 記録画面の選択中の日付を、日付が変わったときに動かす(#551。あさ・よるのホーム)。
 * - 入力していない(editing=false)で今日を見ていたら onFollow(新しい今日) を呼ぶ。
 * - 入力途中で今日を見ていたら、isSavedRecord(前の今日) が false のときだけ askToday に今日を入れる
 *   (保存済みのその日の記録を直しているときは、その日を選んでいるので聞かない)。
 * - 入力をやめた(editing が false に戻った)ら、聞くのをやめる。
 */
export function useSelectedDateRollover({
  selectedDate,
  editing,
  onFollow,
  isSavedRecord,
}: {
  selectedDate: string | null;
  editing: boolean;
  onFollow: (nextToday: string) => void;
  /** 入力中の記録が、前の今日の日付ですでに保存されている記録かどうか。渡さなければ保存済みでないとみなす。 */
  isSavedRecord?: (previousToday: string) => Promise<boolean>;
}): { today: string; askToday: string | null; dismissAsk: () => void } {
  const today = useToday();
  const [asking, setAsking] = useState(false);
  const [wasEditing, setWasEditing] = useState(editing);
  if (wasEditing !== editing) {
    setWasEditing(editing);
    if (!editing) setAsking(false);
  }
  // 保存済みかの確かめは非同期なので、答えが来た時点でまだ入力中かを見る。
  const editingRef = useRef(editing);
  useEffect(() => {
    editingRef.current = editing;
  });

  useOnDayChange(today, (previousToday, nextToday) => {
    const decision = decideDayRollover({ selectedDate, previousToday, editing });
    if (decision === "follow") {
      setAsking(false);
      onFollow(nextToday);
      return;
    }
    if (decision === "keep") return;
    const check = isSavedRecord ? isSavedRecord(previousToday) : Promise.resolve(false);
    void check
      .catch(() => false)
      .then((saved) => {
        if (!saved && editingRef.current) setAsking(true);
      });
  });

  const dismissAsk = useCallback(() => setAsking(false), []);
  // 聞いている間にもう一度日付が変わっても、知らせは常に「いまの今日」を示す。
  return { today, askToday: asking ? today : null, dismissAsk };
}
