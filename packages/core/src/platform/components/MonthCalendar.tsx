"use client";

import { WEEKDAYS, toMonthOf } from "../date";
import { getHolidayName } from "../holidays";
import { TAP_AREA_44 } from "../tapTarget";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

// V は、アプリの結果(Outcome)の型。結果ごとの色(Tailwind のクラス名)はアプリが持ち、dotStyles・softStyles で渡す
// (core は、動的に組み立てたクラス名を検出できないので、クラス名の文字列そのものをアプリ側に置く)。
export interface MonthCalendarProps<V extends string> {
  year: number;
  month: number; // 1-12
  todayValue: string; // YYYY-MM-DD
  statusByDate: Map<string, V | null> | undefined;
  /** 結果ごとの塗り色(ドット)。 */
  dotStyles: Record<V, string>;
  /** 結果ごとの淡い背景色(セル)。 */
  softStyles: Record<V, string>;
  /**
   * 結果ごとの名前(「スムーズ」など)。渡すと、日付の読み上げ名に「記録あり(スムーズ)」を入れ、カレンダーの下に色の凡例を出す(#528)。
   * 色の違いが分からなくても、どの日がどの結果かを文字で分かるようにする。
   */
  statusLabels?: Record<V, string>;
  onMonthChange: (year: number, month: number) => void;
  // 以下2つはホーム画面の記録フロー(日付を選ぶ用途)でのみ渡す。
  // 省略すると読み取り専用のカレンダーになり、日セルはボタンにならない(#4の傾向タブ)。
  selectedDate?: string; // YYYY-MM-DD、記録の入力対象日
  onSelectDate?: (date: string) => void;
}

export function MonthCalendar<V extends string>({
  year,
  month,
  todayValue,
  statusByDate,
  dotStyles,
  softStyles,
  statusLabels,
  onMonthChange,
  selectedDate,
  onSelectDate,
}: MonthCalendarProps<V>) {
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  function goPrevMonth() {
    if (month === 1) onMonthChange(year - 1, 12);
    else onMonthChange(year, month - 1);
  }
  function goNextMonth() {
    if (month === 12) onMonthChange(year + 1, 1);
    else onMonthChange(year, month + 1);
  }

  // 日付を選べるカレンダーでは今日を選び直し、読み取り専用では今月の表示へ戻す。
  function goToday() {
    if (onSelectDate) {
      onSelectDate(todayValue);
      return;
    }
    const { year: y, month: m } = toMonthOf(todayValue);
    onMonthChange(y, m);
  }

  const isDisplayingCurrentMonth = `${year}-${pad2(month)}` === todayValue.slice(0, 7);

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={goPrevMonth}
          aria-label="前の月"
          className="-my-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--sub)]"
        >
          ◀
        </button>
        <div className="flex items-center gap-2">
          <p className="text-[13px] font-bold">
            {year}年{month}月
          </p>
          {!isDisplayingCurrentMonth && (
            <button
              type="button"
              onClick={goToday}
              className={`relative rounded-full border border-[var(--line)] px-2 py-0.5 text-[12px] text-[var(--sub)] ${TAP_AREA_44}`}
            >
              {onSelectDate ? "今日" : "今月"}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={goNextMonth}
          aria-label="次の月"
          className="-my-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--sub)]"
        >
          ▶
        </button>
      </div>

      {/* 日付を選べるカレンダーでは、行の高さを 44px にして押せる範囲を広げ、日付の丸(36px)は今の大きさのまま(#527)。
          隣の日との当たり判定は重ならない(各日のボタンは自分の枠の中だけ)。 */}
      <div className={`grid grid-cols-7 text-center ${onSelectDate ? "" : "gap-y-1"}`}>
        {WEEKDAYS.map((w, i) => (
          <span
            key={w}
            className={`text-[12px] ${
              i === 0 ? "text-[var(--holiday)]" : i === 6 ? "text-[var(--saturday)]" : "text-[var(--sub)]"
            }`}
          >
            {w}
          </span>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <span key={`blank-${idx}`} />;
          const value = `${year}-${pad2(month)}-${pad2(day)}`;
          const isSelected = value === selectedDate;
          const isToday = value === todayValue;
          const status = statusByDate?.get(value);
          // 日本の祝日(#3-1)・土曜/日曜の色分け(#4-1)。選択中セルは既にアクセントで
          // 強調されているため、数字の色分けは非選択時のみ行う(選択色とぶつからないように)。
          const holidayName = getHolidayName(value);
          const dayOfWeek = new Date(year, month - 1, day).getDay();
          const weekdayTextClassName =
            holidayName || dayOfWeek === 0
              ? "text-[var(--holiday)] font-bold"
              : dayOfWeek === 6
                ? "text-[var(--saturday)] font-bold"
                : "text-[var(--ink)]";
          const cellClassName = `relative mx-auto flex h-9 w-9 flex-col items-center justify-center gap-0.5 rounded-full text-[13px] ${
            isSelected
              ? "bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]"
              : isToday
                ? `border border-[var(--accent)] ${weekdayTextClassName} ${status ? softStyles[status] : ""}`
                : `${weekdayTextClassName} ${status ? softStyles[status] : ""}`
          }`;
          const dot = (
            <span
              className={`h-1 w-1 rounded-full ${status ? dotStyles[status] : ""} ${
                isSelected && status ? "ring-1 ring-[var(--accent-ink)]" : ""
              }`}
            />
          );
          // 未来日は記録の対象外(傾向・リマインド・Pushが「今日」基準のため)。選べないようにする(#134)。
          const isFuture = value > todayValue;
          // 読み上げ名と title(#528)。日付・祝日・記録の有無と結果・選べない理由を文字で伝える(色のドットだけに頼らない)。
          // statusByDate に無い日は記録なし、null は結果の無い記録。
          const recordLabel =
            status === undefined ? null : status && statusLabels ? `記録あり(${statusLabels[status]})` : "記録あり";
          const futureNote = onSelectDate && isFuture ? "未来の日は選べません" : null;
          const dayLabel = [`${day}日`, holidayName, recordLabel, futureNote].filter(Boolean).join(" ");
          const titleLabel = [holidayName, recordLabel, futureNote].filter(Boolean).join(" ") || undefined;

          // 読み取り専用(傾向タブ)ではタップしても何も起きないため、ボタンにはしない。
          if (!onSelectDate) {
            return (
              <span
                key={value}
                className={cellClassName}
                aria-current={isToday ? "date" : undefined}
                title={titleLabel}
              >
                <span aria-hidden="true">{day}</span>
                <span className="sr-only">{dayLabel}</span>
                {dot}
              </span>
            );
          }

          return (
            <button
              key={value}
              type="button"
              onClick={() => onSelectDate(value)}
              disabled={isFuture}
              aria-pressed={isSelected}
              aria-current={isToday ? "date" : undefined}
              aria-label={dayLabel}
              title={titleLabel}
              className={`flex h-11 w-full items-center justify-center ${isFuture ? "opacity-40" : ""}`}
            >
              <span className={cellClassName}>
                <span>{day}</span>
                {dot}
              </span>
            </button>
          );
        })}
      </div>
      {statusLabels && (
        // 色の凡例(#528)。どの色がどの結果かを、カレンダーの下に1行で出す。
        <ul aria-label="色の見かた" className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[12px] text-[var(--sub)]">
          {(Object.keys(statusLabels) as V[]).map((status) => (
            <li key={status} className="flex items-center gap-1">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotStyles[status]}`} />
              {statusLabels[status]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
