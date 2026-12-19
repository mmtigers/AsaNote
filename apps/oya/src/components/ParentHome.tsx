"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateLabel } from "@note/core/platform/date";
import { fetchOwnRecordStatuses, type RecordStatus } from "@/lib/db/records";
import { describeServerError } from "@/lib/errors";
import { todayJst } from "@/lib/jst";
import { DAY_STATE_LABELS as STATE_LABELS, datesBetween, datesToShow, dayState, periodOf, type DayState } from "@/lib/recordStats";

/** 「10月4日」の形(週の見出し用)。 */
function monthDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
}

/**
 * 親のホーム。今日の記録への入口と、7日ずつの記録の状況(過去の日も開いて修正できる)。
 * 「前の週を見る」「次の週を見る」で7日ずつさかのぼれる(#578)。週の区切りは家族側の画面(FamilyHome)と同じ
 * 「今日までの7日」を0とする数え方で、家族に参加した日より前の日は、記録が無ければ出さない(家族側と同じ扱い)。
 */
export function ParentHome({ userId, joinedAt }: { userId: string; joinedAt?: string }) {
  const today = todayJst();
  const [offset, setOffset] = useState(0);
  const period = periodOf("week", offset, today);
  const loadKey = `${userId}:${period.from}:${period.to}`;
  const [statuses, setStatuses] = useState<{ key: string; map: Map<string, RecordStatus> } | null>(null);
  // 今日の状況は、今週を読み込んだときに控える(前の週を見ている間も、一番上の入口に出し続ける)。
  const [todayState, setTodayState] = useState<DayState | null>(null);
  const [error, setError] = useState<{ key: string; error: unknown } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchOwnRecordStatuses(userId, period.from, period.to)
      .then((list) => {
        if (cancelled) return;
        const map = new Map(list.map((s) => [s.recordDate, s]));
        setStatuses({ key: loadKey, map });
        if (period.to === today) setTodayState(dayState(map.get(today)));
      })
      .catch((e) => {
        if (!cancelled) setError({ key: loadKey, error: e });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, period.from, period.to, today, loadKey]);

  const current = statuses?.key === loadKey ? statuses.map : null;
  const currentError = error?.key === loadKey ? error.error : null;
  const joinedOn = joinedAt ? todayJst(new Date(joinedAt)) : undefined;
  const days = current ? datesToShow(period.from, period.to, current, joinedOn) : datesBetween(period.from, period.to);
  const heading = offset === 0 ? "この1週間" : `${monthDay(period.from)}〜${monthDay(period.to)}`;

  return (
    <section className="flex flex-col gap-4">
      <Link
        href={`/record?date=${today}`}
        className="flex min-h-20 flex-col items-center justify-center rounded-3xl bg-[var(--accent-strong)] px-4 py-5 text-center text-[var(--accent-ink)]"
      >
        <span className="text-2xl font-bold">{todayState === "completed" ? "今日の記録を見る・直す" : "今日の記録をつける"}</span>
        {todayState && <span className="mt-1 text-base">今日: {STATE_LABELS[todayState]}</span>}
      </Link>

      <h2 className="mt-2 text-lg font-bold">{heading}</h2>
      {currentError !== null && (
        <p role="alert" className="text-base text-[var(--danger)]">
          {describeServerError(currentError, "記録の状況を読み込めませんでした。")}
        </p>
      )}
      {current && days.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-base">この期間は、家族に参加する前です。</p>
      ) : (
        <ul aria-label={`${heading}の記録`} className="flex flex-col gap-2">
          {days.map((date) => {
            const state = current ? dayState(current.get(date)) : null;
            return (
              <li key={date}>
                <Link
                  href={`/record?date=${date}`}
                  className="flex min-h-12 items-center justify-between rounded-2xl bg-[var(--surface)] px-4 py-3 text-base"
                >
                  <span>{date === today ? `今日(${formatDateLabel(date)})` : formatDateLabel(date)}</span>
                  <span className={state === "completed" ? "font-bold text-[var(--calm-text)]" : "text-[var(--sub)]"}>{state ? STATE_LABELS[state] : "…"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* 8日以上前の記録も、少ない操作で開けるようにする(#578)。押せる高さは 48px 以上。 */}
      <nav aria-label="週の切り替え" className="flex justify-between gap-3 text-base">
        <button
          type="button"
          onClick={() => setOffset(offset + 1)}
          className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 font-medium text-[var(--accent-text)]"
        >
          ← 前の週を見る
        </button>
        {offset > 0 && (
          <button
            type="button"
            onClick={() => setOffset(offset - 1)}
            className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 font-medium text-[var(--accent-text)]"
          >
            次の週を見る →
          </button>
        )}
      </nav>
    </section>
  );
}
