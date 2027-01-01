"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MonthCalendar } from "@/components/MonthCalendar";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { PartnerRecordStatus } from "@/components/PartnerRecordStatus";
import { RecordReminderNotice } from "@/components/RecordReminderNotice";
import { LiaisonMemoNotice } from "@/components/LiaisonMemoNotice";
import { ReleaseNotice } from "@/components/ReleaseNotice";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useChildren, useEffectiveChildId } from "@/lib/db/children";
import { setSelectedChildId } from "@/lib/db/selectedChild";
import { useRecordStatusForMonth } from "@/lib/db/queries";
import { findLatestOwnRecordForDate } from "@/lib/db/records";
import { RecordHeader } from "./_home/RecordHeader";
import { RecordFormView } from "./_home/RecordFormView";
import { useStepNavigation } from "./_home/useStepNavigation";
import { useRecordForm } from "./_home/useRecordForm";
import { useIdleMeter } from "./_home/useIdleMeter";
import { useDraftPersistence } from "./_home/useDraftPersistence";
import { clearDraft, draftMatches, loadDraft } from "./_home/draftStorage";
import { OtherDraftNotice } from "./_home/OtherDraftNotice";
import { useHasDraft } from "@/lib/draft";
import { DiscardChangesDialog, DraftResumeNotice, requestLeave, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import type { Draft, Step } from "./_home/types";
import { clampToToday, diffInDays, formatDateLabel, toDateInputValue, toMonthOf } from "@note/core/platform/date";
import { useSelectedDateRollover } from "@note/core/platform/useDayRollover";
import { DayRolloverNotice } from "@note/core/platform/components/DayRolloverNotice";
import { ClientOnly } from "@note/core/platform/components/ClientOnly";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { FirstTimeTips } from "@note/core/platform/components/FirstTimeTips";
import { useRecordFlowResetListener } from "@/lib/recordFlowReset";
import { track } from "@/lib/analytics";

const noop = () => {};

/** ホームから記録の画面を開いた起点(計測 record_flow_started の entry_point)。 */
type EntryPoint = "home_calendar" | "in_app_reminder";

// 静的な HTML に出す、日付の決まらない枠。見出し・カレンダーの場所を空けておく。
function HomeFallback() {
  return (
    <div className="mx-auto max-w-md">
      <RecordHeader step="home" dateLabel={null} onBack={noop} />
      <main className="flex min-h-[70vh] flex-col px-4 py-5">
        <ReleaseNotice />
        <SkeletonGroup>
          <Skeleton className="h-[352px] w-full rounded-3xl" />
        </SkeletonGroup>
      </main>
    </div>
  );
}

// 「今日」は端末の時刻で決まる。静的な HTML に描くと、ビルドした日の日付が残って React のエラー(#418)になるので、
// 端末で動き始めてから描く。
export default function HomePage() {
  return (
    <ClientOnly fallback={<HomeFallback />}>
      <HomeContent />
    </ClientOnly>
  );
}

function HomeContent() {
  const { session } = useAuth();
  const [date, setDate] = useState(() => toDateInputValue(new Date()));
  // カレンダーに表示中の月。通常は選択中の日付(date)の月と一致するが、
  // カレンダーの◀▶で日付を変えずに月だけ閲覧できるよう別のstateにしている。
  const [displayMonth, setDisplayMonth] = useState(() => toMonthOf(date));

  // 選択中の日付を変える(カレンダーのタップ・アプリ内リマインドなどから呼ぶ)。表示中の月も選択した日付に合わせて追従させる。
  function changeDate(next: string) {
    setDate(next);
    setDisplayMonth(toMonthOf(next));
  }

  const { step, stepTransition, goToStep, restoreStep, goBack, goHome } = useStepNavigation();

  // 「今日」は開いたまま 0 時をまたいだり、翌朝アプリに戻ったりしたときに更新する(#551)。
  // 今日を見ていて入力していなければ選択中の日付も今日へ移し、入力途中なら今日へ移すかを聞く。
  const formIdRef = useRef<string | null>(null);
  const rolloverRef = useRef<{ userId: string | null; childId: string | null }>({ userId: null, childId: null });
  const { today: todayValue, askToday, dismissAsk } = useSelectedDateRollover({
    selectedDate: date,
    editing: step === "form",
    onFollow: changeDate,
    isSavedRecord: async (previousToday) => {
      const { userId, childId } = rolloverRef.current;
      const saved = await findLatestOwnRecordForDate(previousToday, userId, childId);
      return !!saved && saved.id === formIdRef.current;
    },
  });

  // タイムラインの「編集する」から日付指定で遷移してきた場合は、その日付(+子ども)を
  // 開いた上で記録内容に応じたステップまで自動で進める(一度きり)。
  // editChildIdOverrideは、子ども一覧の取得(非同期)が完了する前でも正しい子どもで
  // 記録を検索できるようにするための同期的な上書き値(useEffectiveChildIdは
  // useChildren()の読み込み中はnullを返してしまうため)。
  const cameFromEditLink = useRef(false);
  const [editChildIdOverride, setEditChildIdOverride] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedDate = params.get("date");
    const requestedChildId = params.get("childId");
    if (requestedDate) {
      // 未来日(や読めない値)は記録の対象外なので今日に丸める(#134)。この場合は「その日の記録を
      // 編集する」リンクとして成り立たないため、記録フォームは自動で開かず、通常のホームを出す。
      const clampedDate = clampToToday(requestedDate, todayValue);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URLの初期パラメータをstateへ反映する、マウント時一度きりの初期化
      changeDate(clampedDate);
      if (clampedDate !== requestedDate) return;
      if (requestedChildId) {
        setEditChildIdOverride(requestedChildId);
        setSelectedChildId(requestedChildId);
      }
      cameFromEditLink.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- マウント時一度きりの初期化(todayValueはマウント時に確定する値)
  }, []);

  const children = useChildren();
  const resolvedChildId = useEffectiveChildId();
  const effectiveChildId = editChildIdOverride ?? resolvedChildId;
  const multipleChildren = !!children && children.length > 1;

  // 子ども切り替えUIを直接操作したら、編集リンク由来の上書きは役目を終える
  // (以後は通常通りuseEffectiveChildIdの解決結果に従う)。
  function handleSelectChild(id: string | null) {
    setEditChildIdOverride(null);
    setSelectedChildId(id);
  }

  const monthKey = `${displayMonth.year}-${String(displayMonth.month).padStart(2, "0")}`;
  const statusByDate = useRecordStatusForMonth(monthKey, effectiveChildId);

  // 記録フォームを開いている間の放置の時間を測り、保存時に record_saved へ付ける(所要時間から差し引く用)。
  const getIdleSeconds = useIdleMeter(step === "form");

  const {
    form,
    setForm,
    loaded,
    setCustomReasonTags,
    saveError,
    reasonOptions,
    preview,
    selectOutcome,
    reasonsCleared,
    handleSave,
    justSavedRef,
    isDirty,
    resumeDraft,
    carryInputToDate,
  } = useRecordForm({
    date,
    today: todayValue,
    userId: session?.user.id,
    childId: effectiveChildId,
    multipleChildren,
    cameFromEditLink,
    restoreStep,
    goHome,
    getIdleSeconds,
  });

  useDraftPersistence({ loaded, date, step, form, childId: effectiveChildId, multipleChildren, justSavedRef, isDirty });

  useEffect(() => {
    formIdRef.current = form.id;
    rolloverRef.current = { userId: session?.user.id ?? null, childId: effectiveChildId };
  });

  // 入力途中に日付が変わって「今日にする」を選んだら、入力した内容のまま今日の記録にする。
  function moveInputToToday() {
    carryInputToDate(todayValue);
    changeDate(todayValue);
    dismissAsk();
  }

  // 記録フローの途中で下部ナビの「ホーム」を押したときは、「← もどる」と同じくホームへ戻す。
  // 入力を変えていれば下書きが残り(useDraftPersistence)、ホームに「続ける/捨てる」が出る(#514)。
  // 別の入力途中が残っていてこの入力を下書きにできないとき(otherDraftGuard)は、確認で「捨てる」を選んでから戻る。
  const pauseReasonRef = useRef<"bottom_nav_reset" | null>(null);
  const resetToHomeStep = useCallback(() => {
    if (step === "home") return false;
    const leave = () => {
      pauseReasonRef.current = "bottom_nav_reset";
      goHome();
    };
    // 確認のダイアログも履歴を1つ積んでいて、閉じたあとに自分で戻す。重ねて戻すと1つ分しか戻らないので、それが済んでから戻る。
    const leaveAfterDialog = () => window.addEventListener("popstate", () => setTimeout(leave, 0), { once: true });
    if (!requestLeave(leaveAfterDialog)) leave();
    return true;
  }, [step, goHome]);
  useRecordFlowResetListener(resetToHomeStep);

  // 入力途中の下書き(1つだけ)。どの日付・どの子のものかで、出す知らせを決める。
  const hasDraft = useHasDraft();
  const storedDraft = hasDraft ? loadDraft() : null;
  const draftIsHere = storedDraft !== null && draftMatches(storedDraft, date, effectiveChildId, multipleChildren);
  // ホームでは、「もどる」で離れて残した下書き(#514)と、別の日・別の子の入力途中(#553)に「続ける/捨てる」を出す。
  // 開いた日付・子どもの記録の途中(step が form)は、読み込みで記録の画面へ戻すので出さない。
  const pausedDraft = step === "home" && storedDraft && (storedDraft.step === "home" || !draftIsHere) ? storedDraft : null;
  // 記録の画面では、この記録とは別の入力途中(別の日・別の子、または「もどる」で残した下書き)が残っていれば知らせる(#552)。
  const otherDraft = step === "form" && loaded && storedDraft && !(storedDraft.step === "form" && draftIsHere) ? storedDraft : null;

  // 別の入力途中が残っている間は、この記録の入力を下書きに残さない(useDraftPersistence)。入力を変えたまま
  // 下のタブ・再読み込みで離れるときは、捨ててよいかを確かめる。
  const otherDraftGuard = useUnsavedChangesGuard(otherDraft !== null && isDirty());

  // 「◯◯さんの12月18日(木)」。子どもの名前は、子どもが2人以上の家庭でだけ添える。
  function draftLabel(draft: Draft): string {
    const child = multipleChildren && draft.childId ? children?.find((c) => c.id === draft.childId) : undefined;
    return `${child ? `${child.name}さんの` : ""}${formatDateLabel(draft.date)}`;
  }

  // 下書きの日付・子どもへ切り替える。切り替えた先の読み込みで、下書きを記録の画面へ戻す。
  function switchToDraft(draft: Draft) {
    if ((draft.childId ?? null) !== effectiveChildId) handleSelectChild(draft.childId ?? null);
    if (draft.date !== date) changeDate(draft.date);
  }

  function handleResumeDraft() {
    const resumed = resumeDraft();
    if (!resumed) return;
    if (resumed.here) {
      track("record_flow_resumed", { resumed_step: "form" }, { userId: session?.user.id, recordId: resumed.draft.form.id });
      goToStep("form", "forward");
      return;
    }
    switchToDraft(resumed.draft);
  }

  // 記録の画面の「そちらを開く」(#552)。いまの画面のまま、下書きの日付・子どもの記録へ切り替える。
  function handleOpenOtherDraft() {
    const resumed = resumeDraft({ inForm: true });
    if (!resumed) return;
    track("record_flow_resumed", { resumed_step: "form" }, { userId: session?.user.id, recordId: resumed.draft.form.id });
    if (!resumed.here) switchToDraft(resumed.draft);
  }

  // ステップ遷移の計測(record_step_viewed)と、保存を伴わずにhomeへ戻ったときの
  // 離脱計測(record_flow_paused)。入力を変えていれば下書きが残り(useDraftPersistence)、
  // ホームの「続ける」(record_flow_resumed)から再開できる。
  // 日付のタップでは、日付とステップが同時に変わる。その日の記録を読み終えてから(loaded)、遷移ごとに1回だけ送る。
  const lastNonHomeStepRef = useRef<Step>("home");
  const pendingStartRef = useRef<EntryPoint | null>(null);
  const trackedSeqRef = useRef(0);
  useEffect(() => {
    if (!loaded || trackedSeqRef.current === stepTransition.seq) return;
    trackedSeqRef.current = stepTransition.seq;
    const startedFrom = pendingStartRef.current;
    pendingStartRef.current = null;
    if (step === "home") {
      // 読み終える前に戻ったときは、始めたことも送っていないので、離脱も送らない。
      if (startedFrom) {
        pauseReasonRef.current = null;
        return;
      }
      if (justSavedRef.current) {
        justSavedRef.current = false;
      } else {
        track(
          "record_flow_paused",
          { last_step: lastNonHomeStepRef.current, reason: pauseReasonRef.current ?? "back_navigation" },
          { userId: session?.user.id, recordId: form.id }
        );
      }
      pauseReasonRef.current = null;
      return;
    }
    lastNonHomeStepRef.current = step;
    if (startedFrom) {
      track(
        "record_flow_started",
        { entry_point: startedFrom, is_edit: form.outcome !== null, date_offset_days: diffInDays(todayValue, date) },
        { userId: session?.user.id, recordId: form.id }
      );
    }
    track("record_step_viewed", { step, direction: stepTransition.direction }, { userId: session?.user.id, recordId: form.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ステップ遷移(seq)と読み込みの完了だけで発火させたい
  }, [stepTransition.seq, loaded]);

  // 下書きを残したまま別の記録を始めるときは、下書きが1つしか残せないので、捨ててよいか確かめる
  // (同じ日・同じ子なら、その下書きの続きから)。#514, #553
  const [startAfterDiscard, setStartAfterDiscard] = useState<(() => void) | null>(null);
  function withPausedDraftCheck(targetDate: string, start: () => void) {
    const draft = pausedDraft;
    if (!draft) return start();
    if (draftMatches(draft, targetDate, effectiveChildId, multipleChildren)) return handleResumeDraft();
    setStartAfterDiscard(() => () => {
      clearDraft();
      start();
    });
  }

  // 日付を選んで、その日の記録の画面を開く。すでに記録があれば、その内容を読み込んだ状態で開く。
  // 計測(record_flow_started)は、記録の有無と id が決まる読み込みのあとに送る(下の effect)。
  function openRecord(targetDate: string, entryPoint: EntryPoint) {
    withPausedDraftCheck(targetDate, () => {
      pendingStartRef.current = entryPoint;
      changeDate(targetDate);
      goToStep("form", "forward");
      window.scrollTo(0, 0);
    });
  }

  function handleCalendarSelect(next: string) {
    // カレンダーの「今日」は、別の月を見ているときだけ出て、今日の日付で呼ばれる。記録は開かず、今月の表示へ戻すだけにする
    // (日付のタップは、必ず表示中の月の日付になる)。
    const month = toMonthOf(next);
    if (month.year !== displayMonth.year || month.month !== displayMonth.month) {
      setDisplayMonth(month);
      return;
    }
    openRecord(next, "home_calendar");
  }

  // 選択中の日付が今日かどうかで、「今日は/その日は」の文言を出し分ける
  // (過去日を選んでいるのに「今日の様子」と表示されるのはおかしいため)。
  const isTodaySelected = date === todayValue;

  return (
    <div className="mx-auto max-w-md">
      <RecordHeader step={step} dateLabel={formatDateLabel(date)} onBack={goBack} />

      <main className="flex min-h-[70vh] flex-col overflow-x-hidden px-4 py-5">
        {step === "form" && askToday && <DayRolloverNotice today={askToday} onMoveToToday={moveInputToToday} onKeep={dismissAsk} />}
        {step === "home" && <ReleaseNotice />}
        {/* 中身が無い(知らせることが無い)ときは、余白も出さない。 */}
        {step === "home" && (
          <div className="mb-3 flex flex-col gap-3 empty:hidden">
            <LiaisonMemoNotice />
          </div>
        )}
        {otherDraftGuard.dialog}
        {otherDraft && (
          <OtherDraftNotice
            message={`${draftLabel(otherDraft)}の入力途中があります`}
            isDirty={isDirty}
            onOpen={handleOpenOtherDraft}
            onDiscard={clearDraft}
          />
        )}
        {pausedDraft && (
          <div className="mb-3">
            <DraftResumeNotice
              message={`${draftLabel(pausedDraft)}の入力途中があります`}
              onResume={handleResumeDraft}
              onDiscard={clearDraft}
            />
            <DiscardChangesDialog
              open={startAfterDiscard !== null}
              message={`${draftLabel(pausedDraft)}の入力途中の下書きは消えます。`}
              onDiscard={() => {
                const start = startAfterDiscard;
                setStartAfterDiscard(null);
                start?.();
              }}
              onCancel={() => setStartAfterDiscard(null)}
            />
          </div>
        )}
        {step === "home" && <PartnerRecordStatus childId={effectiveChildId} />}
        {step === "home" && children && children.length > 1 && (
          <div className="mb-3">
            <ChildSwitcher childList={children} selectedId={effectiveChildId} onSelect={handleSelectChild} />
          </div>
        )}
        {step === "home" && (
          <div className="mb-4">
            <MonthCalendar
              year={displayMonth.year}
              month={displayMonth.month}
              selectedDate={date}
              todayValue={todayValue}
              statusByDate={statusByDate}
              onSelectDate={handleCalendarSelect}
              onMonthChange={(year, month) => setDisplayMonth({ year, month })}
            />
            <p className="mt-2 text-center text-[12px] text-[var(--sub)]">日付をタップすると、記録できます</p>
          </div>
        )}
        {step === "home" && (
          <RecordReminderNotice
            child={
              multipleChildren
                ? { id: effectiveChildId, name: children?.find((c) => c.id === effectiveChildId)?.name }
                : undefined
            }
            // 別の日を見ていても、常に「今日」の記録を開く。
            onStartRecording={() => openRecord(todayValue, "in_app_reminder")}
          />
        )}
        <div
          key={`${step}-${stepTransition.seq}`}
          className={`flex flex-1 flex-col justify-end gap-3.5 ${
            stepTransition.seq === 0
              ? ""
              : stepTransition.direction === "forward"
                ? "step-enter-right"
                : "step-enter-left"
          }`}
        >
          {/* 初めて使う人向けの説明(#543)。カレンダーを押し下げないよう、その下に置く。閉じると二度と出ない。 */}
          {step === "home" && (
            <FirstTimeTips
              storageKey="asa-note:first-time-tips"
              tips={[
                "毎朝のようすを選ぶだけで記録できます。理由やメモは、書ける日だけで大丈夫です。",
                "記録はあとから直せます。カレンダーの日付をタップすると、その日の記録を開けます。",
                "ログインすると、家族と記録を共有できます。ログインしないと、この端末の中だけに残ります。",
              ]}
            />
          )}

          {step === "form" && (
            <RecordFormView
              date={date}
              isTodaySelected={isTodaySelected}
              outcome={form.outcome}
              onSelectOutcome={selectOutcome}
              reasonOptions={reasonOptions}
              reasonTags={form.reasonTags}
              reasonsCleared={reasonsCleared}
              onReasonTagsChange={(next) => setForm((f) => ({ ...f, reasonTags: next }))}
              onAddCustomReasonTag={(tag) => setCustomReasonTags((prev) => [...prev, tag])}
              wakeTime={form.wakeTime}
              onWakeTimeChange={(value) => setForm((f) => ({ ...f, wakeTime: value }))}
              departTime={form.departTime}
              onDepartTimeChange={(value) => setForm((f) => ({ ...f, departTime: value }))}
              memo={form.memo}
              onMemoChange={(value) => setForm((f) => ({ ...f, memo: value }))}
              preview={preview}
              loaded={loaded}
              saveError={saveError}
              onSave={handleSave}
            />
          )}
        </div>
      </main>

    </div>
  );
}
