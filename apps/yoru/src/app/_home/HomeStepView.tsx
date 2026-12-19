"use client";

import type { ReactNode } from "react";
import { LoginStatus } from "@/components/LoginStatus";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { ReleaseNotice } from "@/components/ReleaseNotice";
import { PartnerRecordStatus } from "@/components/PartnerRecordStatus";
import { RecordReminderNotice } from "@/components/RecordReminderNotice";
import { LiaisonMemoNotice } from "@/components/LiaisonMemoNotice";
import { MonthCalendar } from "@/components/MonthCalendar";
import { OUTCOME_OPTIONS, type Outcome } from "@/constants/choices";
import { formatDateLabel, toMonthOf } from "@note/core/platform/date";
import { FirstTimeTips } from "@note/core/platform/components/FirstTimeTips";
import { ActionError } from "@note/core/platform/components/FormError";
import type { LocalRecord } from "@/lib/db/localDb";
import { useRecordPhotos } from "@/lib/db/photos";
import { buildRecordPreview } from "@/lib/recordPreview";
import type { Child } from "@/types/models";

interface HomeStepViewProps {
  today: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  viewMonth: { year: number; month: number };
  onMonthChange: (year: number, month: number) => void;
  statusByDate: Map<string, Outcome | null> | undefined;
  childList: Child[];
  childId: string | null;
  onSelectChild: (id: string | null) => void;
  ownRecord: LocalRecord | null | undefined;
  onStart: () => void;
  /** 「もどる」で離れて残した下書きの知らせ(#514)。 */
  draftNotice?: ReactNode;
  /** 記録を開けなかったときの文。記録ボタンのすぐ上に出す(#568)。 */
  openError?: string | null;
}

function RecordSummary({ record, onEdit }: { record: LocalRecord; onEdit: () => void }) {
  const photos = useRecordPhotos(record.id);
  const outcome = OUTCOME_OPTIONS.find((o) => o.value === record.outcome);
  const preview = buildRecordPreview({ ...record, photoCount: photos?.length ?? 0 });

  return (
    <button
      type="button"
      onClick={onEdit}
      className="w-full rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left"
    >
      <p className="text-base font-bold">
        {outcome?.emoji} {outcome?.label}
      </p>
      {preview && <p className="mt-1 line-clamp-3 text-[13px] text-[var(--sub)]">{preview}</p>}
      <p className="mt-2 text-xs font-semibold text-[var(--accent-text)]">✏️ 記録を編集する</p>
    </button>
  );
}

export function HomeStepView({
  today,
  selectedDate,
  onSelectDate,
  viewMonth,
  onMonthChange,
  statusByDate,
  childList,
  childId,
  onSelectChild,
  ownRecord,
  onStart,
  draftNotice,
  openError,
}: HomeStepViewProps) {
  const isToday = selectedDate === today;
  const hasRecord = !!ownRecord?.outcome;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <header className="flex items-start justify-between gap-3">
        <h1 className="shrink-0 whitespace-nowrap text-lg font-bold">🌙 {formatDateLabel(selectedDate)}のきろく</h1>
        <div className="min-w-0">
          <LoginStatus />
        </div>
      </header>

      <ReleaseNotice />

      {draftNotice}

      {isToday && <PartnerRecordStatus childId={childId} />}
      {isToday && <RecordReminderNotice childId={childId} onStartRecording={onStart} />}
      {isToday && <LiaisonMemoNotice />}

      {childList.length >= 2 && <ChildSwitcher childList={childList} selectedId={childId} onSelect={onSelectChild} />}

      <MonthCalendar
        year={viewMonth.year}
        month={viewMonth.month}
        todayValue={today}
        statusByDate={statusByDate}
        onMonthChange={onMonthChange}
        selectedDate={selectedDate}
        onSelectDate={(date) => {
          onSelectDate(date);
          const { year, month } = toMonthOf(date);
          if (year !== viewMonth.year || month !== viewMonth.month) onMonthChange(year, month);
        }}
      />

      <ActionError message={openError} className="-mb-2" />

      {ownRecord && hasRecord ? (
        <RecordSummary record={ownRecord} onEdit={onStart} />
      ) : (
        <button
          type="button"
          onClick={onStart}
          className="rounded-full bg-[var(--accent-strong)] py-4 text-[15px] font-bold text-[var(--accent-ink)]"
        >
          🌙 {isToday ? "今夜の様子を記録する" : "この日の様子を記録する"}
        </button>
      )}

      {/* 初めて使う人向けの説明(#543。あさノートと同じ形)。記録ボタンを押し下げないよう、その下に置く。閉じると二度と出ない。 */}
      <FirstTimeTips
        storageKey="yoru-note:first-time-tips"
        tips={[
          "夜のようすを選ぶだけで記録できます。時刻・きっかけ・試した対応・写真は、残せる日だけで大丈夫です。",
          "記録はあとから直せます。カレンダーで日を選ぶと、その日の記録を開けます。",
          "ログインすると、家族と記録を共有できます。ログインしないと、この端末の中だけに残ります。",
        ]}
      />
    </main>
  );
}
