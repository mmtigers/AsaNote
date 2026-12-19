"use client";

import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { useMemo, useState } from "react";
import { matchesChildFilter } from "@note/core/childRecord/childFilter";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { StatsPeriodSwitcher } from "@note/core/childRecord/components/StatsPeriodSwitcher";
import { DEFAULT_STATS_PERIOD, filterRecordsByPeriod, statsPeriodLabel, type StatsPeriod } from "@note/core/childRecord/stats/period";
import { MonthCalendar } from "@/components/MonthCalendar";
import { SkeletonList } from "@note/core/platform/components/Skeleton";
import { EmptyState } from "@note/core/platform/components/EmptyState";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useChildren } from "@/lib/db/children";
import { buildMemberEmailMap, useGroupMembers } from "@note/core/family/db/groups";
import { useSharedDisplayNames } from "@note/core/family/group/useSharedDisplayNames";
import { useRecordsTimeline } from "@/lib/db/queries";
import type { LocalRecord } from "@/lib/db/localDb";
import { OUTCOME_OPTIONS, type Outcome } from "@/constants/choices";
import { OUTCOME_COLOR_STYLES } from "@/constants/outcomeStyles";
import { toMonthOf } from "@note/core/platform/date";
import { useToday } from "@note/core/platform/useToday";
import { normalizeTags } from "@/lib/normalizeTag";
import {
  outcomeByDate,
  recordsForWakeTimeBucket,
  recordsForWeekday,
  smoothRateByWakeTime,
  smoothRateByWeekday,
  type SmoothRateStat,
} from "./aggregate";
import { StatsDetailSheet } from "./StatsDetailSheet";

interface TagCount {
  tag: string;
  count: number;
  records: LocalRecord[];
}

// タグ別の件数と、そのタグに該当する記録一覧(#3-3の詳細表示用)をまとめて返す。
function countTags(records: LocalRecord[], pick: (r: LocalRecord) => string[]): TagCount[] {
  const byTag = new Map<string, LocalRecord[]>();
  for (const r of records) {
    // 末尾の「、」「。」だけが違うタグは同じ理由として数える(保存済みのデータは書き換えない)。
    for (const tag of normalizeTags(pick(r))) {
      const list = byTag.get(tag);
      if (list) list.push(r);
      else byTag.set(tag, [r]);
    }
  }
  return Array.from(byTag.entries())
    .map(([tag, list]) => ({ tag, count: list.length, records: list }))
    .sort((a, b) => b.count - a.count);
}

function BarList({
  title,
  data,
  total,
  onSelect,
}: {
  title: string;
  data: TagCount[];
  total: number;
  onSelect: (item: TagCount) => void;
}) {
  if (data.length === 0) return null;
  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-bold">{title}</h2>
      <div className="flex flex-col gap-2.5">
        {data.slice(0, 6).map((item) => (
          <button
            key={item.tag}
            type="button"
            onClick={() => onSelect(item)}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-28 flex-none truncate text-[13px] text-[var(--ink)]">{item.tag}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)]"
                style={{ width: `${Math.max(6, (item.count / total) * 100)}%` }}
              />
            </div>
            <span className="w-6 flex-none text-right text-[12px] tabular-nums text-[var(--sub)]">
              {item.count}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

// 曜日別・起床時刻別のスムーズ率(#4)。件数も併記するのは、1〜2件しかない行の割合を
// 傾向として読み違えないようにするため。
function SmoothRateList({
  title,
  hint,
  data,
  onSelect,
}: {
  title: string;
  hint: string;
  data: SmoothRateStat[];
  onSelect: (stat: SmoothRateStat) => void;
}) {
  if (data.length === 0) return null;
  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      <h2 className="text-sm font-bold">{title}</h2>
      <p className="mb-3 mt-1 text-[12px] text-[var(--sub)]">{hint}</p>
      <div className="flex flex-col gap-2.5">
        {data.map((stat) => (
          <button
            key={stat.key}
            type="button"
            onClick={() => onSelect(stat)}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-16 flex-none truncate text-[13px] text-[var(--ink)]">{stat.label}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)]"
                style={{ width: `${stat.rate}%` }}
              />
            </div>
            <span className="w-8 flex-none text-right text-[12px] font-bold tabular-nums text-[var(--ink)]">
              {stat.rate}%
            </span>
            <span className="w-8 flex-none text-right text-[12px] tabular-nums text-[var(--sub)]">
              {stat.total}件
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function StatsPage() {
  const { session, loading: authLoading } = useAuth();
  const records = useRecordsTimeline();
  const children = useChildren();
  const members = useGroupMembers();
  const emailMap = useMemo(() => buildMemberEmailMap(members), [members]);
  const memberNames = useSharedDisplayNames(members);
  // タイムラインと同様、常に「すべて」から始める(独立したローカルstate)。
  const [filterChildId, setFilterChildId] = useState<string | null>(null);
  // 集計の期間(#546)。子どもの切り替えと同じく、開くたびに既定(すべて)から始める。
  const [period, setPeriod] = useState<StatsPeriod>(DEFAULT_STATS_PERIOD);
  // 開いたまま日付が変わっても、カレンダーの「今日」を追う(#551)。
  const todayValue = useToday();
  // カレンダーに表示中の月。◀▶で過去の月も振り返れるようにstateで持つ。
  const [displayMonth, setDisplayMonth] = useState(() => toMonthOf(todayValue));
  // 子どもが複数いるときだけ、詳細シートの記録に子ども名を出す。未分類の記録があるときだけ「未分類」の絞り込みを出す(#127)。
  const childNames = useMemo(
    () => new Map<string, string>((children ?? []).map((c) => [c.id, c.name])),
    [children]
  );  const avatarUrls = useChildAvatarUrls(children);
  const childAvatars = useMemo(
    () => new Map<string, string>((children ?? []).flatMap((c) => (c.avatar_path && avatarUrls.get(c.avatar_path) ? [[c.id, avatarUrls.get(c.avatar_path)!] as [string, string]] : []))),
    [children, avatarUrls]
  );

  const hasUnassigned = useMemo(() => records?.some((r) => !r.childId) ?? false, [records]);
  // 子どもで絞った記録(カレンダーは月で見るものなので、期間では絞らずこれを使う)。
  const childRecords = useMemo(
    () => records?.filter((r) => matchesChildFilter(r.childId, filterChildId)),
    [records, filterChildId]
  );
  // カレンダー以外の集計は、選んだ期間の記録だけで出す(#546)。
  const filteredRecords = useMemo(
    () => (childRecords ? filterRecordsByPeriod(childRecords, period, todayValue) : undefined),
    [childRecords, period, todayValue]
  );

  // 傾向タブの各項目タップ時の詳細表示(#3-3)。開いている項目のタイトルと
  // 該当する記録一覧を持たせ、nullなら非表示。
  const [detail, setDetail] = useState<{ title: string; records: LocalRecord[] } | null>(null);
  function openDetail(title: string, detailRecords: LocalRecord[]) {
    setDetail({ title, records: detailRecords });
  }

  // カレンダーの色分け用(#4)。ホーム画面のカレンダーと違い、パートナーの記録も
  // 含めた「その日の結果」を見る(振り返りが目的のため)。
  const calendarStatus = useMemo(
    () => (childRecords ? outcomeByDate(childRecords) : undefined),
    [childRecords]
  );

  const summary = useMemo(() => {
    if (!filteredRecords || !childRecords) return null;
    const total = filteredRecords.length;

    // 「今日はどうだった？」を選んで保存した記録のみが対象(未選択・旧形式の記録は除く)。
    const classified = filteredRecords.filter((r): r is LocalRecord & { outcome: Outcome } => !!r.outcome);
    const byOutcome = OUTCOME_OPTIONS.map((opt) => {
      const matched = classified.filter((r) => r.outcome === opt.value);
      return {
        ...opt,
        count: matched.length,
        rate: classified.length ? Math.round((matched.length / classified.length) * 100) : 0,
        records: matched,
      };
    });

    const smoothRecords = byOutcome.find((o) => o.value === "smooth")?.records ?? [];
    const notSmoothRecords = classified.filter((r) => r.outcome !== "smooth");

    return {
      total,
      allTotal: childRecords.length,
      classifiedTotal: classified.length,
      byOutcome,
      positiveReasons: countTags(smoothRecords, (r) => r.reasonTags),
      negativeReasons: countTags(notSmoothRecords, (r) => r.reasonTags),
      byWeekday: smoothRateByWeekday(filteredRecords),
      byWakeTime: smoothRateByWakeTime(filteredRecords),
    };
  }, [filteredRecords, childRecords]);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-6">
      <header>
        <h1 className="text-lg font-bold">🌷 傾向</h1>
        <p className="mt-1 text-xs text-[var(--sub)]">
          いい日も気になる日も、どちらも振り返れるようにまとめています。
        </p>
      </header>

      {children && children.length > 1 && (
        <ChildSwitcher childList={children} selectedId={filterChildId} onSelect={setFilterChildId}
          allowAll
          allowUnassigned={hasUnassigned}
        />
      )}

      {!summary ? (
        <SkeletonList rows={3} />
      ) : summary.allTotal === 0 ? (
        // 何が見えるようになるかと、記録する画面へのボタンを出す(#542)。
        <EmptyState
          title="記録がまだ無いので、傾向はまだ出ていません。"
          description="記録すると、結果の内訳とカレンダーがここに出ます。何日か続けると、曜日や起床時刻ごとのスムーズ率と、よかった日・気になる日に多い理由も見えてきます。"
          action={{ label: "記録する", href: "/" }}
        />
      ) : (
        <>
          <StatsPeriodSwitcher value={period} onChange={setPeriod} />
          {summary.total === 0 ? (
            <p role="status" className="rounded-3xl bg-[var(--surface-2)] px-4 py-5 text-center text-sm text-[var(--sub)]">
              {statsPeriodLabel(period)}の記録は0件です。期間を「すべて」にすると、これまでの記録の傾向を見られます。
            </p>
          ) : (
          <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-bold">{period === "all" ? "これまでの内訳" : `${statsPeriodLabel(period)}の内訳`}</h2>
              <span className="text-[12px] text-[var(--sub)]">
                {period === "all" ? `全${summary.total}件` : `この期間の記録は${summary.total}件です`}
              </span>
            </div>

            {summary.classifiedTotal > 0 ? (
              <>
                <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-[var(--surface-2)]">
                  {summary.byOutcome.map((o) =>
                    o.count > 0 ? (
                      <div
                        key={o.value}
                        className={OUTCOME_COLOR_STYLES[o.value]}
                        style={{ width: `${o.rate}%` }}
                      />
                    ) : null
                  )}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {summary.byOutcome.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => openDetail(`${o.emoji} ${o.label}`, o.records)}
                      disabled={o.count === 0}
                      className="rounded-2xl py-1 text-center disabled:opacity-60"
                    >
                      <p className="text-lg leading-none">{o.emoji}</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{o.count}</p>
                      <p className="text-[12px] text-[var(--sub)]">{o.label}({o.rate}%)</p>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-2 text-[12px] text-[var(--sub)]">
                「今日はどうだった？」を選んで記録すると、ここに内訳が出ます。
              </p>
            )}
          </section>
          )}

          <div className="flex flex-col gap-2">
            <MonthCalendar
              year={displayMonth.year}
              month={displayMonth.month}
              todayValue={todayValue}
              statusByDate={calendarStatus}
              onMonthChange={(year, month) => setDisplayMonth({ year, month })}
            />
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-[var(--sub)]">
              {OUTCOME_OPTIONS.map((o) => (
                <span key={o.value} className="flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${OUTCOME_COLOR_STYLES[o.value]}`} />
                  {o.label}
                </span>
              ))}
            </div>
            {period !== "all" && (
              <p className="text-center text-[12px] text-[var(--sub)]">カレンダーは期間に関係なく、月ごとにすべての記録を出しています。</p>
            )}
          </div>

          <SmoothRateList
            title="📅 曜日別のスムーズ率"
            hint="結果を選んで記録した日だけを数えています。タップすると詳細を見られます。"
            data={summary.byWeekday}
            onSelect={(stat) =>
              openDetail(`${stat.label}曜日`, recordsForWeekday(filteredRecords ?? [], stat.key))
            }
          />
          <SmoothRateList
            title="⏰ 起床時刻とスムーズ率"
            hint="起床時刻を入力した記録だけを数えています。タップすると詳細を見られます。"
            data={summary.byWakeTime}
            onSelect={(stat) =>
              openDetail(stat.label, recordsForWakeTimeBucket(filteredRecords ?? [], stat.key))
            }
          />

          <BarList
            title="😊 よかった日によく見られる理由"
            data={summary.positiveReasons}
            total={summary.total}
            onSelect={(item) => openDetail(`理由: ${item.tag}`, item.records)}
          />
          <BarList
            title="😣 気になる日によく見られる理由"
            data={summary.negativeReasons}
            total={summary.total}
            onSelect={(item) => openDetail(`理由: ${item.tag}`, item.records)}
          />
        </>
      )}

      {detail && (
        <StatsDetailSheet
          title={detail.title}
          records={detail.records}
          currentUserId={session?.user.id}
          authLoading={authLoading}
          emailMap={emailMap}
          memberNames={memberNames}
          childNames={childNames}
          childAvatars={childAvatars}
          onClose={() => setDetail(null)}
        />
      )}
    </main>
  );
}
