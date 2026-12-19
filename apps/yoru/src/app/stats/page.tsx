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
import { EFFECT_OPTIONS, OUTCOME_OPTIONS } from "@/constants/choices";
import { OUTCOME_COLOR_STYLES } from "@/constants/outcomeStyles";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useChildren } from "@/lib/db/children";
import { buildMemberEmailMap, useGroupMembers } from "@note/core/family/db/groups";
import { useSharedDisplayNames } from "@note/core/family/group/useSharedDisplayNames";
import type { LocalRecord } from "@/lib/db/localDb";
import { useMorningRecords, type MorningOutcome } from "@/lib/db/morning";
import { useRecordsTimeline } from "@/lib/db/queries";
import { toMonthOf } from "@note/core/platform/date";
import { useToday } from "@note/core/platform/useToday";
import {
  outcomeByBedtime,
  recordsForBedtime,
  countOutcomes,
  countTags,
  formatMinutes,
  outcomeByDate,
  outcomeByFriendPromise,
  outcomeByHomeworkStart,
  recordsForFriendPromise,
  recordsForHomeworkStart,
  recordsForOutcome,
  recordsForResponseTag,
  recordsForTag,
  responseEffectStats,
  type OutcomeBucket,
  type OutcomeCounts,
  type TagCount,
} from "./aggregate";
import { StatsDetailSheet } from "./StatsDetailSheet";
import { morningByBedtime, morningByNightOutcome, pairNightWithNextMorning, type MorningBucket } from "./morning";

const CARD = "rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm";

// 様子ごとの割合を積み上げた横バー。
function OutcomeBar({ counts, total }: { counts: OutcomeCounts; total: number }) {
  return (
    <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
      {OUTCOME_OPTIONS.map((o) =>
        counts[o.value] > 0 ? (
          <div
            key={o.value}
            className={OUTCOME_COLOR_STYLES[o.value]}
            style={{ width: `${(counts[o.value] / total) * 100}%` }}
          />
        ) : null
      )}
    </div>
  );
}

// 件数も併記するのは、1〜2件しかない行の割合を傾向として読み違えないようにするため。
function OutcomeBucketList({
  title,
  hint,
  data,
  onSelect,
}: {
  title: string;
  hint: string;
  data: OutcomeBucket[];
  onSelect: (bucket: OutcomeBucket) => void;
}) {
  if (data.length === 0) return null;
  return (
    <section className={CARD}>
      <h2 className="text-sm font-bold">{title}</h2>
      <p className="mb-3 mt-1 text-[12px] text-[var(--sub)]">{hint}</p>
      <div className="flex flex-col gap-2.5">
        {data.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => onSelect(b)}
            aria-label={`${b.label}の記録を見る`}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-20 flex-none truncate text-[13px]">{b.label}</span>
            <OutcomeBar counts={b.counts} total={b.total} />
            <span className="w-9 flex-none text-right text-[12px] font-bold tabular-nums">{b.roughRate}%</span>
            <span className="w-8 flex-none text-right text-[12px] tabular-nums text-[var(--sub)]">{b.total}件</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const MORNING_STYLES: Record<MorningOutcome, string> = {
  smooth: "bg-[var(--accent)]",
  reluctant: "bg-[var(--amber)]",
  absent: "bg-[var(--calm)]",
};
const MORNING_LABELS: Record<MorningOutcome, string> = { smooth: "スムーズ", reluctant: "行き渋り", absent: "お休み" };

// あさノートの翌朝の結果。右の%は「行き渋り+お休み」の割合。
function MorningBucketList({ title, hint, data }: { title: string; hint: string; data: MorningBucket[] }) {
  if (data.length === 0) return null;
  return (
    <section className={CARD}>
      <h2 className="text-sm font-bold">{title}</h2>
      <p className="mb-3 mt-1 text-[12px] text-[var(--sub)]">{hint}</p>
      <div className="flex flex-col gap-3">
        {data.map((b) => (
          <div key={b.key}>
            <div className="flex items-center gap-2.5">
              <span className="w-20 flex-none truncate text-[13px]">{b.label}</span>
              <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                {(Object.keys(MORNING_STYLES) as MorningOutcome[]).map((k) =>
                  b.counts[k] > 0 ? (
                    <div key={k} className={MORNING_STYLES[k]} style={{ width: `${(b.counts[k] / b.total) * 100}%` }} />
                  ) : null
                )}
              </div>
              <span className="w-9 flex-none text-right text-[12px] font-bold tabular-nums">
                {b.total > 0 ? `${b.strugglingRate}%` : "―"}
              </span>
              <span className="w-8 flex-none text-right text-[12px] tabular-nums text-[var(--sub)]">{b.total}件</span>
            </div>
            <p className="ml-[calc(5rem+0.625rem)] mt-0.5 text-[12px] text-[var(--sub)]">
              {(Object.keys(MORNING_LABELS) as MorningOutcome[]).map((k) => `${MORNING_LABELS[k]}${b.counts[k]}`).join(" ・ ")}
              {b.averageWakeMinutes !== null && ` ・ 平均起床 ${formatMinutes(b.averageWakeMinutes)}`}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function TagBarList({
  title,
  data,
  onSelect,
}: {
  title: string;
  data: TagCount[];
  onSelect: (item: TagCount) => void;
}) {
  if (data.length === 0) return null;
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <section className={CARD}>
      <h2 className="mb-3 text-sm font-bold">{title}</h2>
      <div className="flex flex-col gap-2.5">
        {data.slice(0, 6).map((item) => (
          <button
            key={item.tag}
            type="button"
            onClick={() => onSelect(item)}
            aria-label={`${item.tag}の記録を見る`}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-28 flex-none truncate text-[13px]">{item.tag}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)]"
                style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }}
              />
            </div>
            <span className="w-6 flex-none text-right text-[12px] tabular-nums text-[var(--sub)]">{item.count}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function StatsPage() {
  const { session, loading: authLoading } = useAuth();
  const members = useGroupMembers();
  const emailMap = useMemo(() => buildMemberEmailMap(members), [members]);
  const memberNames = useSharedDisplayNames(members);
  const [detail, setDetail] = useState<{ title: string; records: LocalRecord[] } | null>(null);
  const records = useRecordsTimeline();
  const children = useChildren();
  const morningRecords = useMorningRecords();
  const [filterChildId, setFilterChildId] = useState<string | null>(null);
  // 集計の期間(#546。あさノートと同じ形)。開くたびに既定(すべて)から始める。
  const [period, setPeriod] = useState<StatsPeriod>(DEFAULT_STATS_PERIOD);
  // 開いたまま日付が変わっても、カレンダーの「今日」を追う(#551)。
  const todayValue = useToday();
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
  const filtered = useMemo(
    () => (childRecords ? filterRecordsByPeriod(childRecords, period, todayValue) : undefined),
    [childRecords, period, todayValue]
  );

  const summary = useMemo(() => {
    if (!filtered || !childRecords) return null;
    const rough = filtered.filter((r) => r.outcome === "rough" || r.outcome === "storm");
    return {
      total: filtered.length,
      allTotal: childRecords.length,
      outcomes: countOutcomes(filtered),
      calendar: outcomeByDate(childRecords),
      hwStart: outcomeByHomeworkStart(filtered),
      friend: outcomeByFriendPromise(filtered),
      bed: outcomeByBedtime(filtered),
      triggers: countTags(rough, (r) => r.trigger),
      responses: responseEffectStats(filtered),
    };
  }, [filtered, childRecords]);

  // あさノートの記録が読めるとき(共有モード)だけ、夜 → 翌朝の傾向を出す。
  const morning = useMemo(() => {
    if (!filtered || !morningRecords) return null;
    const pairs = pairNightWithNextMorning(filtered, morningRecords);
    return {
      pairs: pairs.length,
      byBedtime: morningByBedtime(pairs),
      byNight: morningByNightOutcome(pairs, OUTCOME_OPTIONS),
    };
  }, [filtered, morningRecords]);

  const childList = children ?? [];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-6">
      <header>
        <h1 className="text-lg font-bold">傾向</h1>
        <p className="mt-1 text-xs text-[var(--sub)]">夜のようすの傾向をまとめています。</p>
      </header>

      {childList.length >= 2 && (
        <ChildSwitcher childList={childList} selectedId={filterChildId} onSelect={setFilterChildId}
          allowAll
          allowUnassigned={hasUnassigned}
        />
      )}

      {!summary ? (
        <SkeletonList rows={3} />
      ) : summary.allTotal === 0 ? (
        // 何が見えるようになるかと、記録する画面へのボタンを出す(#542。あさノートと同じ形)。
        <EmptyState
          title="記録がまだ無いので、傾向はまだ出ていません。"
          description="記録すると、様子の内訳とカレンダーがここに出ます。何日か続けると、宿題を始めた時刻・友達との約束・消灯時刻と様子の関係や、荒れた日のきっかけ、効いた対応も見えてきます。"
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
          <section className={CARD}>
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-bold">{period === "all" ? "様子の内訳" : `${statsPeriodLabel(period)}の様子の内訳`}</h2>
              <span className="text-[12px] text-[var(--sub)]">
                {period === "all" ? `全${summary.total}件` : `この期間の記録は${summary.total}件です`}
              </span>
            </div>
            {summary.outcomes.total > 0 ? (
              <>
                <div className="mt-3 flex">
                  <OutcomeBar counts={summary.outcomes.counts} total={summary.outcomes.total} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {OUTCOME_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() =>
                        setDetail({ title: `${o.emoji} ${o.label}`, records: recordsForOutcome(filtered ?? [], o.value) })
                      }
                      aria-label={`${o.label}の記録を見る`}
                      className="rounded-2xl py-1 text-center"
                    >
                      <p className="text-lg leading-none">{o.emoji}</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{summary.outcomes.counts[o.value]}</p>
                      <p className="text-[12px] text-[var(--sub)]">{o.label}</p>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-2 text-[12px] text-[var(--sub)]">今夜の様子を選んで記録すると、内訳が出ます。</p>
            )}
          </section>
          )}

          <div className="flex flex-col gap-2">
            <MonthCalendar
              year={displayMonth.year}
              month={displayMonth.month}
              todayValue={todayValue}
              statusByDate={summary.calendar}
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

          <OutcomeBucketList
            title="📚 宿題開始時刻と様子"
            hint="バーは様子の割合、右の%は荒れた(少し荒れた+大荒れ)割合。開始時刻と様子を入力した記録だけ。"
            data={summary.hwStart}
            onSelect={(b) =>
              setDetail({ title: `宿題開始 ${b.label}`, records: recordsForHomeworkStart(filtered ?? [], b.key) })
            }
          />
          <OutcomeBucketList
            title="👫 友達との約束と様子"
            hint="「約束あり」「約束なし」を選んだ記録だけ。"
            data={summary.friend}
            onSelect={(b) =>
              setDetail({ title: `友達と${b.label}`, records: recordsForFriendPromise(filtered ?? [], b.key) })
            }
          />

          <OutcomeBucketList
            title="🌙 消灯時刻と様子"
            hint="バーは様子の割合、右の%は荒れた割合。消灯と様子を入力した記録だけ。"
            data={summary.bed}
            onSelect={(b) => setDetail({ title: `消灯 ${b.label}`, records: recordsForBedtime(filtered ?? [], b.key) })}
          />

          {morning && morning.pairs > 0 && (
            <>
              <MorningBucketList
                title="☀️ 消灯時刻と翌朝(あさノート)"
                hint={`夜の消灯の時間帯と、翌朝のあさノートの結果。右の%は行き渋り+お休みの割合。翌朝の記録がある${morning.pairs}夜が対象。`}
                data={morning.byBedtime}
              />
              <MorningBucketList
                title="☀️ 夜の様子と翌朝(あさノート)"
                hint="夜が荒れた翌朝は行き渋りやすいか。件数が少ないうちは目安として見てください。"
                data={morning.byNight}
              />
            </>
          )}

          <TagBarList
            title="⚡ 荒れた日のきっかけ"
            data={summary.triggers}
            onSelect={(item) =>
              setDetail({
                title: `きっかけ: ${item.tag}`,
                records: recordsForTag(
                  (filtered ?? []).filter((r) => r.outcome === "rough" || r.outcome === "storm"),
                  (r) => r.trigger,
                  item.tag
                ),
              })
            }
          />

          {summary.responses.length > 0 && (
            <section className={CARD}>
              <h2 className="text-sm font-bold">🤝 効いた対応</h2>
              <p className="mb-3 mt-1 text-[12px] text-[var(--sub)]">
                効き具合を入力した記録だけ。効き具合は1件につき1つのため、複数の対応を選んだ日は同じ評価で数えます。
              </p>
              <div className="flex flex-col gap-3">
                {summary.responses.slice(0, 6).map((s) => (
                  <button
                    key={s.tag}
                    type="button"
                    onClick={() =>
                      setDetail({ title: `対応: ${s.tag}`, records: recordsForResponseTag(filtered ?? [], s.tag) })
                    }
                    aria-label={`${s.tag}の記録を見る`}
                    className="text-left"
                  >
                    <div className="flex items-baseline justify-between">
                      <span className="text-[13px]">{s.tag}</span>
                      <span className="text-[12px] tabular-nums text-[var(--sub)]">{s.total}件</span>
                    </div>
                    <div className="mt-1 flex gap-3 text-[12px] tabular-nums text-[var(--sub)]">
                      {EFFECT_OPTIONS.map((e) => (
                        <span key={e.value}>
                          {e.label} {s.effects[e.value]}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {detail && (
        <StatsDetailSheet
          title={detail.title}
          records={detail.records}
          currentUserId={session?.user.id ?? null}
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
