"use client";

import type { Outcome } from "@/constants/choices";
import { OUTCOME_COLOR_STYLES, OUTCOME_SOFT_STYLES } from "@/constants/outcomeStyles";
import { MonthCalendar as CoreMonthCalendar, type MonthCalendarProps } from "@note/core/platform/components/MonthCalendar";

// 月のカレンダー。実体は @note/core(あさノート・よるノートで同一。#357)。
// 結果(Outcome)の値と色はアプリごとに違うので、このアプリのものを渡す。
export function MonthCalendar(props: Omit<MonthCalendarProps<Outcome>, "dotStyles" | "softStyles">) {
  return <CoreMonthCalendar<Outcome> {...props} dotStyles={OUTCOME_COLOR_STYLES} softStyles={OUTCOME_SOFT_STYLES} />;
}
