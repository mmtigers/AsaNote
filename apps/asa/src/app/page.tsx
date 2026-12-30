"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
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
import { HomeStepView } from "./_home/HomeStepView";
import { RecordFormView } from "./_home/RecordFormView";
import { useStepNavigation } from "./_home/useStepNavigation";
import { useRecordForm } from "./_home/useRecordForm";
import { useIdleMeter } from "./_home/useIdleMeter";
import { useDraftPersistence } from "./_home/useDraftPersistence";
import { clearDraft, draftMatches, loadDraft } from "./_home/draftStorage";
import { OtherDraftNotice } from "./_home/OtherDraftNotice";
import { useHasDraft } from "@/lib/draft";
import { DiscardChangesDialog, DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import type { Draft, Step } from "./_home/types";
import { addDays, clampToToday, diffInDays, isFutureDate, formatDateLabel, toDateInputValue, toMonthOf } from "@note/core/platform/date";
import { useSelectedDateRollover } from "@note/core/platform/useDayRollover";
import { DayRolloverNotice } from "@note/core/platform/components/DayRolloverNotice";
import { ClientOnly } from "@note/core/platform/components/ClientOnly";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { FirstTimeTips } from "@note/core/platform/components/FirstTimeTips";
import { useRecordFlowResetListener } from "@/lib/recordFlowReset";
import { track } from "@/lib/analytics";

// 記録ボタンのスワイプ判定に使う最小移動距離(px)。これ未満は誤操作防止のため無視する。
const SWIPE_THRESHOLD = 50;

const noop = () => {};

// 静的な HTML に出す、日付の決まらない枠。見出し・カレンダー・記録ボタンの場所を空けておく。
function HomeFallback() {
  return (
    <div className="mx-auto max-w-md">
      <RecordHeader step="home" dateLabel={null} onBack={noop} />
      <main className="flex min-h-[70vh] flex-col px-4 py-5">
        <ReleaseNotice />
        <SkeletonGroup className="flex flex-1 flex-col justify-between gap-4">
          <Skeleton className="h-[352px] w-full rounded-3xl" />
          <Skeleton className="h-40 w-full rounded-3xl" />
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

  // 選択中の日付を変える(カレンダーのタップ・記録ボタンのスワイプ・「今日」ショートカット
  // から呼ぶ)。表示中の月も選択した日付に合わせて追従させる。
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
    selectedOutcome,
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

  // 記録フローの途中で下部ナビの「記録する」を押したときは、下書きを消さずにフォームの先頭へ戻す(#514)。
  // (以前はホームへ戻していて、入力途中の印を押すほど入力が消えていた。)
  const pauseReasonRef = useRef<"bottom_nav_reset" | null>(null);
  const resetToHomeStep = useCallback(() => {
    if (step !== "home") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);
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
  const lastNonHomeStepRef = useRef<Step>("home");
  useEffect(() => {
    if (stepTransition.seq === 0 || !loaded) return;
    if (step === "home") {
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
    track("record_step_viewed", { step, direction: stepTransition.direction }, { userId: session?.user.id, recordId: form.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ステップ遷移(seq)が変わった時だけ発火させたい
  }, [stepTransition.seq]);

  // 記録ボタンの左右スワイプで前日/翌日に切り替える。左スワイプ→翌日、右スワイプ→前日
  // (紙のカレンダーをめくる感覚)。スワイプが成立した後の合成クリックでボタンの本来の
  // 動作(記録開始・編集画面を開く等)が誤発火しないよう、suppressClickRefで一度だけ抑制する。
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  function handleRecordPointerDown(e: PointerEvent) {
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  }
  function handleRecordPointerUp(e: PointerEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      suppressClickRef.current = true;
      const next = addDays(date, dx < 0 ? 1 : -1);
      // 今日より先へは進めない(#134)。
      if (!isFutureDate(next, todayValue)) changeDate(next);
    }
  }
  function handleRecordClick(action: () => void) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    action();
  }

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

  function startRecording(entryPoint: "home_start_button" | "in_app_reminder", dateOffsetDays: number) {
    track(
      "record_flow_started",
      { entry_point: entryPoint, is_edit: false, date_offset_days: dateOffsetDays },
      { userId: session?.user.id, recordId: form.id }
    );
    goToStep("form", "forward");
  }

  // リマインダーの「記録する」は常に「今日」の記録を指す(現在カレンダーで別の日を
  // 見ていても、今日に切り替えてから記録画面へ進む)。dateはまだ更新前のためdiffInDaysを
  // 使わず0を直接渡す。
  function handleReminderStartRecording() {
    withPausedDraftCheck(todayValue, () => {
      changeDate(todayValue);
      startRecording("in_app_reminder", 0);
    });
  }

  // すでにその日の記録がある状態から「記録を編集する」を押したときの起点
  // (record_flow_startedのentry_point: "home_edit_existing")。
  function startEditingExisting() {
    track(
      "record_flow_started",
      { entry_point: "home_edit_existing", is_edit: true, date_offset_days: diffInDays(todayValue, date) },
      { userId: session?.user.id, recordId: form.id }
    );
    goToStep("form", "forward");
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
              onSelectDate={changeDate}
              onMonthChange={(year, month) => setDisplayMonth({ year, month })}
            />
          </div>
        )}
        {step === "home" && (
          <RecordReminderNotice
            child={
              multipleChildren
                ? { id: effectiveChildId, name: children?.find((c) => c.id === effectiveChildId)?.name }
                : undefined
            }
            onStartRecording={handleReminderStartRecording}
          />
        )}
        {step === "home" && <LiaisonMemoNotice />}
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
          {step === "home" && (
            <HomeStepView
              loaded={loaded}
              selectedOutcome={selectedOutcome}
              reasonTags={form.reasonTags}
              isTodaySelected={isTodaySelected}
              onPointerDown={handleRecordPointerDown}
              onPointerUp={handleRecordPointerUp}
              onRecordClick={handleRecordClick}
              onEditRecord={() => withPausedDraftCheck(date, startEditingExisting)}
              onStartRecording={() => withPausedDraftCheck(date, () => startRecording("home_start_button", diffInDays(todayValue, date)))}
            />
          )}
          {/* 初めて使う人向けの説明(#543)。記録ボタンを押し下げないよう、その下に置く。閉じると二度と出ない。 */}
          {step === "home" && (
            <FirstTimeTips
              storageKey="asa-note:first-time-tips"
              tips={[
                "毎朝のようすを選ぶだけで記録できます。理由やメモは、書ける日だけで大丈夫です。",
                "記録はあとから直せます。記録ボタンを左右にスワイプすると、前の日・次の日に切り替わります。",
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
