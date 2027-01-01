"use client";

import type { ReactNode } from "react";
import { LoginStatus } from "@/components/LoginStatus";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { ReleaseNotice } from "@/components/ReleaseNotice";
import { PartnerRecordStatus } from "@/components/PartnerRecordStatus";
import { RecordReminderNotice } from "@/components/RecordReminderNotice";
import { LiaisonMemoNotice } from "@/components/LiaisonMemoNotice";
import { MonthCalendar } from "@/components/MonthCalendar";
import type { Outcome } from "@/constants/choices";
import { formatDateLabel, toMonthOf } from "@note/core/platform/date";
import { FirstTimeTips } from "@note/core/platform/components/FirstTimeTips";
import { ActionError } from "@note/core/platform/components/FormError";
import type { Child } from "@/types/models";

interface HomeStepViewProps {
  today: string;
  selectedDate: string;
  /** 日付のタップ。その日の記録の画面を開く。 */
  onOpenDate: (date: string) => void;
  viewMonth: { year: number; month: number };
  onMonthChange: (year: number, month: number) => void;
  statusByDate: Map<string, Outcome | null> | undefined;
  childList: Child[];
  childId: string | null;
  onSelectChild: (id: string | null) => void;
  /** 「もどる」で離れて残した下書きの知らせ(#514)。 */
  draftNotice?: ReactNode;
  /** 記録を開けなかったときの文。カレンダーのすぐ下に出す(#568)。 */
  openError?: string | null;
}

export function HomeStepView({
  today,
  selectedDate,
  onOpenDate,
  viewMonth,
  onMonthChange,
  statusByDate,
  childList,
  childId,
  onSelectChild,
  draftNotice,
  openError,
}: HomeStepViewProps) {
  const isToday = selectedDate === today;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <header className="flex items-start justify-between gap-3">
        <h1 className="shrink-0 whitespace-nowrap text-lg font-bold">🌙 {formatDateLabel(selectedDate)}のきろく</h1>
        <div className="min-w-0">
          <LoginStatus />
        </div>
      </header>

      <ReleaseNotice />
      <LiaisonMemoNotice />

      {draftNotice}

      {isToday && <PartnerRecordStatus childId={childId} />}
      {isToday && <RecordReminderNotice childId={childId} onStartRecording={() => onOpenDate(today)} />}

      {childList.length >= 2 && <ChildSwitcher childList={childList} selectedId={childId} onSelect={onSelectChild} />}

      <MonthCalendar
        year={viewMonth.year}
        month={viewMonth.month}
        todayValue={today}
        statusByDate={statusByDate}
        onMonthChange={onMonthChange}
        selectedDate={selectedDate}
        onSelectDate={(date) => {
          // カレンダーの「今日」は、別の月を見ているときだけ出て、今日の日付で呼ばれる。記録は開かず、今月の表示へ戻すだけにする
          // (日付のタップは、必ず表示中の月の日付になる)。
          const { year, month } = toMonthOf(date);
          if (year !== viewMonth.year || month !== viewMonth.month) onMonthChange(year, month);
          else onOpenDate(date);
        }}
      />

      <ActionError message={openError} className="-mb-2" />
      <p className="-mt-2 text-center text-[12px] text-[var(--sub)]">日付をタップすると、記録できます</p>

      {/* 初めて使う人向けの説明(#543。あさノートと同じ形)。カレンダーを押し下げないよう、その下に置く。閉じると二度と出ない。 */}
      <FirstTimeTips
        storageKey="yoru-note:first-time-tips"
        tips={[
          "夜のようすを選ぶだけで記録できます。時刻・きっかけ・試した対応・写真は、残せる日だけで大丈夫です。",
          "記録はあとから直せます。カレンダーの日付をタップすると、その日の記録を開けます。",
          "ログインすると、家族と記録を共有できます。ログインしないと、この端末の中だけに残ります。",
        ]}
      />
    </main>
  );
}
