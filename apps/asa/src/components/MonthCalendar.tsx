"use client";

import { OUTCOME_OPTIONS, type Outcome } from "@/constants/choices";
import { OUTCOME_COLOR_STYLES, OUTCOME_SOFT_STYLES } from "@/constants/outcomeStyles";
import { MonthCalendar as CoreMonthCalendar, type MonthCalendarProps } from "@note/core/platform/components/MonthCalendar";

// 月のカレンダー。実体は @note/core(あさノート・よるノートで同一。#357)。
// 結果(Outcome)の値と色はアプリごとに違うので、このアプリのものを渡す。
// 結果の名前は、日付の読み上げ名(「12日 記録あり(スムーズ)」)とカレンダーの下の色の凡例に使う(#528)。
const OUTCOME_LABELS = Object.fromEntries(OUTCOME_OPTIONS.map((o) => [o.value, o.shortLabel])) as Record<Outcome, string>;

export function MonthCalendar(props: Omit<MonthCalendarProps<Outcome>, "dotStyles" | "softStyles" | "statusLabels">) {
  return (
    <CoreMonthCalendar<Outcome>
      {...props}
      dotStyles={OUTCOME_COLOR_STYLES}
      softStyles={OUTCOME_SOFT_STYLES}
      statusLabels={OUTCOME_LABELS}
    />
  );
}
