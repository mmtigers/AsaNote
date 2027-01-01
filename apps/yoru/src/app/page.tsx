"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useAuth } from "@/lib/auth/AuthProvider";
import { addDays, diffInDays, isFutureDate, toDateInputValue, toMonthOf } from "@note/core/platform/date";
import { resolveEffectiveChildId, useChildren } from "@/lib/db/children";
import { localDb } from "@/lib/db/localDb";
import { discardUnsavedPhotos, removePhoto, useRecordPhotos } from "@/lib/db/photos";
import { useOwnRecordForDate, useOwnRecordsForHistory, useRecordStatusForMonth } from "@/lib/db/queries";
import { findLatestOwnRecordForDate, saveRecord } from "@/lib/db/records";
import { setSelectedChildId, useSelectedChildId } from "@/lib/db/selectedChild";
import { track } from "@/lib/analytics";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToast } from "@note/core/platform/components/Toast";
import { useRecordFlowResetListener } from "@/lib/recordFlowReset";
import { useHasDraft } from "@/lib/draft";
import { DiscardChangesDialog, DraftResumeNotice } from "@note/core/platform/components/UnsavedChanges";
import { formatDateLabel } from "@note/core/platform/date";
import { useSelectedDateRollover } from "@note/core/platform/useDayRollover";
import { DayRolloverNotice } from "@note/core/platform/components/DayRolloverNotice";
import { clearDraft, loadDraft, saveDraft } from "./_home/draftStorage";
import { emptyForm, formFromRecord, formToInput, type FormState, type Step } from "./_home/formState";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { HomeStepView } from "./_home/HomeStepView";
import { RecordFormView } from "./_home/RecordFormView";
import { RestoredDraftNotice, restoredDraftMessage } from "./_home/RestoredDraftNotice";

// 「ホーム(日付を選ぶ)」と「フォーム(入力する)」は同一ルートの2状態。フォームへ進むと
// history.pushState で履歴を1つ積み、ブラウザ/端末の戻るボタンで home へ戻れる(アプリごと閉じない)。
export default function RecordPage() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;

  const [today, setToday] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number } | null>(null);
  const [step, setStep] = useState<Step>("home");
  const [form, setForm] = useState<FormState | null>(null);
  const showToast = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 記録を開けなかったとき、ホームのカレンダーの下に出す文(#568。以前は window.alert)。
  const [openError, setOpenError] = useState<string | null>(null);
  // 起動時に下書きから開いたとき、その記録の日付(どの日の入力かを一言で知らせる。#570)。
  const [restoredDate, setRestoredDate] = useState<string | null>(null);
  const dismissRestored = useCallback(() => setRestoredDate(null), []);

  // popstate など非同期の経路から最新値を読むための参照。
  const formRef = useRef<FormState | null>(null);
  const initialPhotoIdsRef = useRef<string[]>([]);
  // 表示用(写真の「×」を、保存済みの写真なら外す印だけにするため。#516)。
  const [initialPhotoIds, setInitialPhotoIds] = useState<string[]>([]);
  const savedRef = useRef(false);
  // 開いた時点のフォーム(入力を変えたかの判定に使う。#514)。下書きから戻したときは null(=変えたものとして扱う)。
  const baselineRef = useRef<string | null>(null);
  const initializedRef = useRef(false);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    formRef.current = form;
  }, [form]);
  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);
  // 今回追加した写真があるか(入力を変えたかの判定に使う)。
  const formPhotos = useRecordPhotos(form?.id ?? null);
  const formPhotosRef = useRef<{ id: string }[]>([]);
  useEffect(() => {
    formPhotosRef.current = formPhotos ?? [];
  }, [formPhotos]);

  const children = useChildren();
  const selectedChildId = useSelectedChildId();
  const childId = resolveEffectiveChildId(children, selectedChildId);
  const childList = useMemo(() => children ?? [], [children]);
  const avatarUrls = useChildAvatarUrls(childList);
  const selectedChild = form ? childList.find((c) => c.id === form.childId) : undefined;

  const monthKey = viewMonth ? `${viewMonth.year}-${String(viewMonth.month).padStart(2, "0")}` : "";
  const statusByDate = useRecordStatusForMonth(monthKey, childId);
  const history = useOwnRecordsForHistory(userId, form ? form.childId : childId);
  const yesterday = useOwnRecordForDate(form ? addDays(form.recordDate, -1) : "", userId, form ? form.childId : childId);

  // 「今日」は開いたまま 0 時をまたいだり、翌朝アプリに戻ったりしたときに更新する(#551。あさノートと同じ形)。
  // 今日を見ていて入力していなければ選択中の日付も今日へ移し、入力途中なら今日へ移すかを聞く。
  const { today: liveToday, askToday, dismissAsk } = useSelectedDateRollover({
    selectedDate: step === "form" && form ? form.recordDate : selectedDate,
    editing: step === "form" && !!form,
    onFollow: (next) => {
      if (!initializedRef.current) return;
      setSelectedDate(next);
      setViewMonth(toMonthOf(next));
    },
    isSavedRecord: async (previousToday) => {
      const current = formRef.current;
      if (!current) return false;
      const saved = await findLatestOwnRecordForDate(previousToday, userIdRef.current, current.childId);
      return !!saved && saved.id === current.id;
    },
  });
  // 初めの描画では、日付が決まるまで(today が null の間)読み込み中を出す。決まったあとは、日付が変わるたびに追う。
  const displayToday = today ? liveToday : null;

  // 入力途中に日付が変わって「今日にする」を選んだら、入力した内容(写真を含む)のまま今日の記録にする。
  // まだ保存していない記録のときだけ聞くので、保存済みの前の日の記録は動かない。
  function moveInputToToday() {
    setForm((f) => (f ? { ...f, recordDate: liveToday } : f));
    setSelectedDate(liveToday);
    setViewMonth(toMonthOf(liveToday));
    setRestoredDate(null);
    dismissAsk();
  }

  const openingRef = useRef(false);
  async function openForm(date: string, forChildId: string | null, entryPoint: "home" | "link" = "home") {
    // 読み込みの間に続けてタップされても、二重に開かない。
    if (openingRef.current) return;
    openingRef.current = true;
    setOpenError(null);
    setSelectedDate(date);
    setViewMonth(toMonthOf(date));
    try {
      await openFormUnsafe(date, forChildId, entryPoint);
    } catch (e) {
      console.error(e);
      setOpenError(describeErrorForUser(e, "記録を開けませんでした"));
    } finally {
      openingRef.current = false;
    }
  }

  async function openFormUnsafe(date: string, forChildId: string | null, entryPoint: "home" | "link") {
    const existing = await findLatestOwnRecordForDate(date, userId, forChildId);
    const next = existing ? formFromRecord(existing) : emptyForm(date, forChildId);
    const photos = existing ? await localDb.photos.where("recordId").equals(existing.id).toArray() : [];
    initialPhotoIdsRef.current = photos.map((p) => p.id);
    setInitialPhotoIds(initialPhotoIdsRef.current);
    savedRef.current = false;
    baselineRef.current = JSON.stringify(next);
    setError(null);
    setRestoredDate(null);
    setForm(next);
    window.history.pushState({ appStep: "form" }, "");
    setStep("form");
    window.scrollTo(0, 0);
    track(
      "evening_record_flow_started",
      { entry_point: entryPoint, is_edit: !!existing, date_offset_days: diffInDays(date, toDateInputValue(new Date())) },
      { userId, recordId: next.id }
    );
  }

  // 初回: 今日の日付を確定し、下書きがあればフォームを復元する。編集リンク(?date=&childId=)も同様。
  // 日付は SSR とずれるため、クライアントでのマウント後に決める。
  /* eslint-disable react-hooks/set-state-in-effect -- マウント後(日付・下書きはクライアントでしか決まらない)に一度だけ初期状態を確定させる */
  useEffect(() => {
    // 自分の記録かどうかの判定(isOwnRecord)に userId が要るので、認証の確定を待つ。
    if (authLoading || initializedRef.current) return;
    initializedRef.current = true;
    const now = toDateInputValue(new Date());
    const params = new URLSearchParams(window.location.search);
    const draft = loadDraft();
    const linkDate = params.get("date");
    // 未来日の?date=は記録の対象外(#134)。編集リンクとして扱わず、通常のホーム(今日)を出す。
    const date = linkDate && /^\d{4}-\d{2}-\d{2}$/.test(linkDate) && !isFutureDate(linkDate, now) ? linkDate : null;

    window.history.replaceState({ ...(window.history.state ?? {}), appStep: "home" }, "");
    setToday(now);

    if (date) {
      const linkChild = params.get("childId");
      if (linkChild) setSelectedChildId(linkChild);
      window.history.replaceState({ appStep: "home" }, "", "/");
      setSelectedDate(date);
      setViewMonth(toMonthOf(date));
      void openForm(date, linkChild ?? null, "link");
      return;
    }

    // 未来日の下書きは復元しない(#134)。使い捨ての下書きなので破棄し、追加済みの写真も残さない。
    // 端末に既にある保存済みの記録(未来日を含む)は消さない。
    if (draft && isFutureDate(draft.form.recordDate, now)) {
      void discardUnsavedPhotos(draft.form.id, new Set(draft.initialPhotoIds));
      clearDraft();
    } else if (draft && draft.step === "form") {
      initialPhotoIdsRef.current = draft.initialPhotoIds;
      baselineRef.current = null;
      setInitialPhotoIds(draft.initialPhotoIds);
      savedRef.current = false;
      setSelectedDate(draft.form.recordDate);
      setViewMonth(toMonthOf(draft.form.recordDate));
      setForm(draft.form);
      setRestoredDate(draft.form.recordDate);
      window.history.pushState({ appStep: "form" }, "");
      setStep("form");
      track("evening_record_flow_resumed", {}, { userId, recordId: draft.form.id });
      return;
    }

    setSelectedDate(now);
    setViewMonth(toMonthOf(now));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 認証の確定後に一度だけ実行する
  }, [authLoading]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // フォームの間は入力内容を下書きとして保存し続ける。
  useEffect(() => {
    if (step === "form" && form) {
      saveDraft({ step: "form", form, initialPhotoIds: initialPhotoIdsRef.current });
    }
  }, [step, form]);

  // 戻るボタン(popstate)でフォームを閉じる。保存済み・何も変えていなければ下書きを消し(今回追加した写真も消す)、
  // 入力を変えていれば、下書きと写真を残してホームに「続ける/捨てる」を出す(#514。以前は戻るだけで入力と写真が消えていた)。
  const pauseReasonRef = useRef<"back" | "bottom_nav_reset">("back");
  useEffect(() => {
    function isDirty(current: FormState): boolean {
      if (baselineRef.current === null || baselineRef.current !== JSON.stringify(current)) return true;
      return formPhotosRef.current.some((p) => !initialPhotoIdsRef.current.includes(p.id));
    }
    function onPopState(e: PopStateEvent) {
      const next = (e.state as { appStep?: Step } | null)?.appStep ?? "home";
      if (next === "form") return;
      const current = formRef.current;
      // すでにホームにいる(確認のダイアログが自分の履歴を戻したとき など)なら、残した下書きに触れない。
      if (!current) return;
      if (!savedRef.current) {
        track("evening_record_flow_paused", { reason: pauseReasonRef.current }, { userId: userIdRef.current, recordId: current.id });
        if (isDirty(current)) {
          saveDraft({ step: "home", form: current, initialPhotoIds: initialPhotoIdsRef.current });
          showToast("入力途中の内容を下書きに残しました");
        } else {
          void discardUnsavedPhotos(current.id, new Set(initialPhotoIdsRef.current));
          clearDraft();
        }
      } else {
        clearDraft();
      }
      setForm(null);
      setError(null);
      setRestoredDate(null);
      setStep("home");
      pauseReasonRef.current = "back";
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [showToast]);

  // 下部ナビの「ホーム」を、フォーム表示中に押したら、「← もどる」と同じくホームへ戻す。
  // 入力を変えていれば下書きが残り、ホームに「続ける/捨てる」が出る(#514)。
  const resetToHome = useCallback(() => {
    if (step !== "form") return false;
    // 保存の途中は、保存が終わると自分でホームへ戻る(重ねて戻すと、アプリの外まで戻ってしまう)。
    if (!saving) {
      pauseReasonRef.current = "bottom_nav_reset";
      window.history.back();
    }
    return true;
  }, [step, saving]);
  useRecordFlowResetListener(resetToHome);

  // 「もどる」で離れて残した下書き(ホームに「続ける/捨てる」を出す)。
  const hasDraft = useHasDraft();
  const pausedDraft = step === "home" && hasDraft ? loadDraft() : null;

  function resumeDraft() {
    const draft = loadDraft();
    if (!draft) return;
    initialPhotoIdsRef.current = draft.initialPhotoIds;
    setInitialPhotoIds(draft.initialPhotoIds);
    savedRef.current = false;
    baselineRef.current = null;
    setError(null);
    setSelectedDate(draft.form.recordDate);
    setViewMonth(toMonthOf(draft.form.recordDate));
    setForm(draft.form);
    saveDraft({ ...draft, step: "form" });
    window.history.pushState({ appStep: "form" }, "");
    setStep("form");
    track("evening_record_flow_resumed", {}, { userId, recordId: draft.form.id });
  }

  // 下書きを残したまま別の記録を始めるときは、下書きが1つしか残せないので、捨ててよいか確かめる(同じ日・同じ子なら続きから)。
  const [startAfterDiscard, setStartAfterDiscard] = useState<(() => void) | null>(null);
  function startForm(date: string, forChildId: string | null) {
    const draft = pausedDraft;
    if (!draft) return void openForm(date, forChildId);
    if (draft.form.recordDate === date && (draft.form.childId ?? null) === forChildId) return resumeDraft();
    setStartAfterDiscard(() => () => {
      discardPausedDraft();
      void openForm(date, forChildId);
    });
  }

  function discardPausedDraft() {
    const draft = loadDraft();
    if (draft) void discardUnsavedPhotos(draft.form.id, new Set(draft.initialPhotoIds));
    clearDraft();
  }

  async function onSave() {
    if (!form || !form.outcome || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveRecord(formToInput(form, userId));
      // 外す印を付けた写真は、保存したここで消す(#516)。
      for (const id of form.removedPhotoIds ?? []) await removePhoto(id);
      savedRef.current = true;
      track("evening_record_saved", { outcome: form.outcome }, { userId, recordId: form.id });
      // 夜の疲れた時間でも保存できたと分かるよう、共通のトーストで知らせる(#524。あさノートと同じ形)。
      showToast("保存しました");
      window.history.back(); // popstate ハンドラがホームへ戻し、下書きを消す
    } catch (e) {
      console.error(e);
      setError(describeErrorForUser(e, "保存に失敗しました"));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || !displayToday || !selectedDate || !viewMonth) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-64 w-full" />
        </SkeletonGroup>
      </main>
    );
  }

  if (step === "form" && form) {
    return (
      <>
        {askToday && (
          <div className="mx-auto max-w-md px-4 pt-4">
            <DayRolloverNotice today={askToday} onMoveToToday={moveInputToToday} onKeep={dismissAsk} />
          </div>
        )}
        {restoredDate && (
          <div className="mx-auto max-w-md px-4 pt-4">
            <RestoredDraftNotice message={restoredDraftMessage(restoredDate, liveToday)} onDismiss={dismissRestored} />
          </div>
        )}
        <RecordFormView
          form={form}
          onChange={(patch) => {
            // フォームで何か操作したら、下書きを開いた一言は消す(#570)。
            setRestoredDate(null);
            setForm((f) => (f ? { ...f, ...patch } : f));
          }}
          history={history ?? []}
          yesterday={yesterday ?? null}
          childName={selectedChild?.name ?? null}
          isToday={form.recordDate === liveToday}
          childAvatarUrl={selectedChild?.avatar_path ? avatarUrls.get(selectedChild.avatar_path) : null}
          initialPhotoIds={initialPhotoIds}
          saving={saving}
          error={error}
          onSave={onSave}
          onBack={() => window.history.back()}
        />
      </>
    );
  }

  return (
    <HomeStepView
      today={displayToday}
      selectedDate={selectedDate}
      onOpenDate={(date) => startForm(date, childId)}
      viewMonth={viewMonth}
      onMonthChange={(year, month) => setViewMonth({ year, month })}
      statusByDate={statusByDate}
      childList={childList}
      childId={childId}
      onSelectChild={setSelectedChildId}
      openError={openError}
      draftNotice={
        pausedDraft?.step === "home" ? (
          <>
            <DraftResumeNotice
              message={`${formatDateLabel(pausedDraft.form.recordDate)}の入力途中があります`}
              onResume={resumeDraft}
              onDiscard={discardPausedDraft}
            />
            <DiscardChangesDialog
              open={startAfterDiscard !== null}
              message={`${formatDateLabel(pausedDraft.form.recordDate)}の入力途中の下書きは消えます。`}
              onDiscard={() => {
                const start = startAfterDiscard;
                setStartAfterDiscard(null);
                // 確認のダイアログは、閉じたあとに自分の履歴を1つ戻す。その前に記録の画面を開くと、開いた画面のほうが閉じてしまうので、済んでから開く。
                if (start) window.addEventListener("popstate", () => setTimeout(start, 0), { once: true });
              }}
              onCancel={() => setStartAfterDiscard(null)}
            />
          </>
        ) : null
      }
    />
  );
}
