"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { findLatestOwnRecordForDate, saveRecord } from "@/lib/db/records";
import { MEMO_MAX_LENGTH, NEGATIVE_REASON_TAGS, POSITIVE_REASON_TAGS, type Outcome } from "@/constants/choices";
import { useOwnRecordsForReasons } from "@/lib/db/queries";
import { normalizeTags } from "@/lib/normalizeTag";
import { countReasonUsage, rankReasonOptions } from "@/lib/reasonOptions";
import { buildDiaryText } from "@/lib/recordPreview";
import { track } from "@/lib/analytics";
import { diffInDays } from "@note/core/platform/date";
import { useToast } from "@note/core/platform/components/Toast";
import { draftMatches, loadDraft, saveDraft } from "./draftStorage";
import { emptyForm, type Draft, type FormState, type Step } from "./types";

interface Options {
  date: string;
  // 今日の日付("YYYY-MM-DD")。record_flow_startedのdate_offset_days算出用。
  today: string;
  userId: string | null | undefined;
  // 複数の子ども対応(#3)。子どもを登録していない家庭では常にnull。
  childId: string | null;
  // 子どもが2人以上の家庭か。子どもを持たない古い下書きを戻してよいかの判定に使う(#552)。
  multipleChildren?: boolean;
  // タイムラインの「編集する」からの遷移かどうか。true→false化とrefの寿命は
  // 呼び出し側(URLの?date=パラメータを読むeffect)が管理する。
  cameFromEditLink: RefObject<boolean>;
  restoreStep: (target: Step) => void;
  goHome: () => void;
  // フォームを開いてから今までの放置の秒数(useIdleMeter)。record_savedのidle_secondsに付け、
  // 所要時間から放置を差し引けるようにする。渡さなければ付けない。
  getIdleSeconds?: () => number;
}

// 選択中の日付の記録フォーム(状態の読み込み・編集・保存)を管理する。
// 保存前の下書き(localStorage)があればそれを優先し、無ければDexieの既存記録
// (無ければ空フォーム)を読み込む。タイムラインの「編集する」から来た場合は、
// 記録フォームを開いた状態にする。
export function useRecordForm({
  date,
  today,
  userId,
  childId,
  multipleChildren = false,
  cameFromEditLink,
  restoreStep,
  goHome,
  getIdleSeconds,
}: Options) {
  const [form, setForm] = useState(emptyForm);
  // 読み込みを終えた記録(日付+子ども)。日付を変えた直後の、まだ前の日の内容が入っている描画を「読み込み済み」としない。
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [customReasonTags, setCustomReasonTags] = useState<string[]>([]);
  // 保存の完了は、レイアウトにある共通のトーストで知らせる(#524)。ホームへ戻っても出る。
  const showToast = useToast();
  // 保存に失敗したときのエラー文。失敗時はフォームを保持し、トースト・ホーム遷移もしない。
  const [saveError, setSaveError] = useState<string | null>(null);
  // この日付に元々(このセッション開始前から)outcome入りの記録が既にあったか。
  // record_savedのis_edit判定に使う(#計測)。下書き復元パスはDexieへ問い合わせ直さない
  // ため(既存の性能上の判断。下のuseEffect参照)、その場合はundefinedのまま=不明として
  // 扱い、is_edit自体を送らない。
  const existingOutcomeAtLoadRef = useRef<Outcome | null | undefined>(undefined);
  // handleSaveの直後にgoHome()するときはrecord_flow_pausedを送らないようにするための
  // フラグ。呼び出し側(page.tsx)のstep監視effectが読んでリセットする。
  const justSavedRef = useRef(false);
  // 読み込んだ時点のフォーム(入力を変えたかの判定に使う。#514)。下書きから戻したときは null(=変えたものとして扱う)。
  const baselineRef = useRef<string | null>(null);

  // 下書き復元によるステップ・履歴の復元は、日付+子どもの組み合わせごとに最初の
  // 1回だけ行う。(session?.user.idの解決などでこのeffectが再実行されても、
  // その都度restoreStepを呼ぶとブラウザ履歴に同じステップが重複して積まれ、
  // 「もどる」を押しても1つ前が同じ画面のままになってしまうため)
  const draftRestoredKeyRef = useRef<string | null>(null);

  // 結果を「スムーズ」⇔それ以外で切り替えると、理由の候補が変わるので選んだ理由を外す(#555)。
  // 外したことを画面で知らせ(reasonsCleared)、外した理由は結果の種類ごとに覚えておいて、元の種類に戻したら戻す。
  const [reasonsCleared, setReasonsCleared] = useState(false);
  const stashedReasonsRef = useRef<{ smooth: string[]; other: string[] }>({ smooth: [], other: [] });

  function setLoadedForm(next: FormState) {
    baselineRef.current = JSON.stringify(next);
    setForm(next);
  }

  const restoreKey = `${date}:${childId ?? ""}`;
  const loaded = loadedKey === restoreKey;

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 日付切り替え直後に前の日付のフォーム内容を一瞬でも出さないための同期リセット
    setLoadedKey(null);
    // 前の日付/子どもでセットされた値が残ったままだと、このセッションのhandleSaveが
    // 別の記録のis_edit判定を使ってしまう(バグ)。日付・子どもが変わるたびに
    // 一旦「不明」へ戻す。
    existingOutcomeAtLoadRef.current = undefined;
    // 理由を外した知らせと、覚えておいた理由は、開いている記録のものだけ。
    setReasonsCleared(false);
    stashedReasonsRef.current = { smooth: [], other: [] };

    // 保存前の下書きがこの日付・この子どものものなら、Dexieの内容より優先して復元する
    // (他の画面を見て戻ってきても、入力途中のデータを失わないため)。別の子の下書きは戻さない(#552)。
    // 「もどる」で離れて残した下書き(step が home)は、ホームの「続ける」から戻す(#514)。
    const draft = loadDraft();
    if (draft && draft.step === "form" && draftMatches(draft, date, childId, multipleChildren)) {
      baselineRef.current = null;
      setForm({ ...draft.form, reasonTags: normalizeTags(draft.form.reasonTags) });
      if (draftRestoredKeyRef.current !== restoreKey) {
        draftRestoredKeyRef.current = restoreKey;
        restoreStep(draft.step);
        track("record_flow_resumed", { resumed_step: draft.step }, { userId, recordId: draft.form.id });
      }
      setLoadedKey(restoreKey);
      return () => {
        active = false;
      };
    }

    findLatestOwnRecordForDate(date, userId ?? null, childId).then((existing) => {
      if (!active) return;
      existingOutcomeAtLoadRef.current = existing?.outcome ?? null;
      if (existing) {
        setLoadedForm({
          id: existing.id,
          outcome: existing.outcome ?? null,
          // 候補は表記をそろえて出すので、選択済みの表示がずれないよう読み込み時にそろえる(保存すると直る)。
          reasonTags: normalizeTags(existing.reasonTags),
          departTime: existing.departTime ?? "",
          memo: existing.memo ?? "",
          wakeTime: existing.wakeTime ?? "",
          wakeTags: existing.wakeTags,
          triggerTags: existing.triggerTags,
          responseTags: existing.responseTags,
          companion: existing.companion ?? "",
          handoff: existing.handoff ?? "",
        });
      } else {
        setLoadedForm(emptyForm());
      }
      if (cameFromEditLink.current) {
        cameFromEditLink.current = false;
        draftRestoredKeyRef.current = restoreKey;
        restoreStep("form");
        if (existing) {
          track(
            "record_flow_started",
            { entry_point: "timeline_edit_link", is_edit: !!existing.outcome, date_offset_days: diffInDays(today, date) },
            { userId, recordId: existing.id }
          );
        }
      }
      setLoadedKey(restoreKey);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cameFromEditLink/restoreStepは日付が変わるたびの再実行対象ではない(refと安定したコールバック)
  }, [date, userId, childId, restoreKey, multipleChildren]);

  /** 読み込んだときから入力を変えたか(#514)。 */
  function isDirty(): boolean {
    return baselineRef.current === null || baselineRef.current !== JSON.stringify(form);
  }

  /**
   * 残した下書きを記録の画面へ戻す。ホームの「続ける」(#514)と、記録の画面の「そちらを開く」(#552)から呼ぶ。
   * いまの日付・子どもの下書きならすぐ戻して here: true。違えば下書きを記録の途中に戻して here: false を返す
   * (呼び出し側が draft の日付・子どもへ切り替えると、上の読み込みで戻る)。下書きが無ければ null。
   * 子どもを持たない古い下書きは、利用者が選んで開いたので、いま選んでいる子の記録として続ける。
   * inForm: すでに記録の画面にいるとき(履歴を積み直さない)。
   */
  function resumeDraft({ inForm = false }: { inForm?: boolean } = {}): { here: boolean; draft: Draft } | null {
    const stored = loadDraft();
    if (!stored) return null;
    const draft: Draft = { ...stored, step: "form", childId: stored.childId == null ? childId : stored.childId };
    saveDraft(draft);
    draftRestoredKeyRef.current = inForm ? `${draft.date}:${draft.childId ?? ""}` : null;
    if (draftMatches(draft, date, childId, multipleChildren)) {
      baselineRef.current = null;
      setForm({ ...draft.form, reasonTags: normalizeTags(draft.form.reasonTags) });
      return { here: true, draft };
    }
    return { here: false, draft };
  }

  // 理由は、自分の過去の記録(この子どもの分)での使用回数が多い順に並べる。追加タグも
  // 記録に残る限り翌日以降の選択肢に出る。まだ読み込み中(undefined)の間は履歴なしとして扱う。
  const reasonHistory = useOwnRecordsForReasons(userId ?? null, childId);
  const reasonOptions = useMemo(() => {
    const positive = form.outcome === "smooth";
    const base = positive ? POSITIVE_REASON_TAGS : NEGATIVE_REASON_TAGS;
    const counts = countReasonUsage(reasonHistory ?? [], positive);
    return rankReasonOptions(base, counts, [...customReasonTags, ...form.reasonTags]);
  }, [form.outcome, customReasonTags, form.reasonTags, reasonHistory]);

  const preview = useMemo(() => {
    if (!form.outcome) return "「今日はどうだった？」から選んでね。";
    return buildDiaryText(form);
  }, [form]);

  function selectOutcome(next: Outcome) {
    // f.outcomeではなくform.outcome(このハンドラ呼び出し時点の値)を見る。setFormの
    // updater内は再実行され得るため、計測イベントはその外で1回だけ送る。
    track(
      "record_outcome_selected",
      { outcome: next, changed_from_existing: form.outcome !== null && form.outcome !== next },
      { userId, recordId: form.id }
    );
    const prevIsSmooth = form.outcome === "smooth";
    const nextIsSmooth = next === "smooth";
    if (prevIsSmooth === nextIsSmooth) {
      setForm((f) => ({ ...f, outcome: next }));
      setReasonsCleared(false);
      return;
    }
    // 理由の候補が入れ替わる。いま選んでいる理由はこの種類の分として覚えておき、切り替えた先の種類で前に選んでいた理由を戻す。
    const stash = stashedReasonsRef.current;
    const removed = form.reasonTags;
    if (removed.length > 0) stash[prevIsSmooth ? "smooth" : "other"] = removed;
    const restored = stash[nextIsSmooth ? "smooth" : "other"];
    stash[nextIsSmooth ? "smooth" : "other"] = [];
    setForm((f) => ({ ...f, outcome: next, reasonTags: restored }));
    setReasonsCleared(removed.length > 0);
  }

  async function handleSave() {
    // #57: textarea の maxLength をすり抜ける経路(貼り付け・下書き復元・IME)があっても、
    // DB の CHECK 制約(2000字)を超えたメモを保存しない。超えると同期が永久に失敗し続ける。
    const memo = form.memo.slice(0, MEMO_MAX_LENGTH);
    setSaveError(null);
    try {
      await saveRecord({
        id: form.id,
        recordDate: date,
        outcome: form.outcome,
        reasonTags: form.reasonTags,
        departTime: form.departTime || null,
        memo: memo || null,
        wakeTime: form.wakeTime || null,
        wakeTags: form.wakeTags,
        triggerTags: form.triggerTags,
        responseTags: form.responseTags,
        companion: form.companion || null,
        handoff: form.handoff || null,
        userId: userId ?? null,
        childId,
      });
    } catch {
      setSaveError("保存できませんでした。入力内容はそのまま残っています。もう一度お試しください。");
      return;
    }
    const properties: Record<string, unknown> = {
      reason_tag_count: form.reasonTags.length,
      has_memo: !!memo,
      depart_time_set: !!form.departTime,
    };
    if (getIdleSeconds) properties.idle_seconds = getIdleSeconds();
    if (existingOutcomeAtLoadRef.current !== undefined) {
      properties.is_edit = existingOutcomeAtLoadRef.current !== null;
    }
    track("record_saved", properties, { userId, recordId: form.id });
    justSavedRef.current = true;
    showToast("💐 保存しました");
    goHome();
  }

  // 入力途中の内容を、別の日付の下書きとして持ち越す(#551。開いたまま日付が変わり「今日にする」を選んだとき)。
  // 呼び出し側がこのあと日付を変えると、上の effect が下書きを読み戻す。すでに記録画面にいるので、
  // 履歴(restoreStep)は積み直さない。
  function carryInputToDate(nextDate: string) {
    saveDraft({ date: nextDate, step: "form", form, childId });
    draftRestoredKeyRef.current = `${nextDate}:${childId ?? ""}`;
  }

  return {
    form,
    setForm,
    loaded,
    customReasonTags,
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
  };
}
