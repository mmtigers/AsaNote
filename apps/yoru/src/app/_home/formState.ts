import { MEMO_MAX_LENGTH, MILESTONES, isRoughOutcome, type DinnerState, type MilestoneKey, type Outcome, type ResponseEffect } from "@/constants/choices";
import type { RecordFormInput } from "@/lib/db/records";
import type { LocalRecord } from "@/lib/db/localDb";
import { normalizeMilestoneValue } from "@/lib/timeBands";

export type Step = "home" | "form";

export interface FormState {
  id: string;
  recordDate: string;
  childId: string | null;
  outcome: Outcome | null;
  times: Partial<Record<MilestoneKey, string>>;
  dinner: DinnerState | null;
  dinnerWhy: string[];
  free: string[];
  friend: string[];
  trigger: string[];
  behavior: string[];
  response: string[];
  responseEffect: ResponseEffect | null;
  body: string[];
  memo: string;
  /** 外す印を付けた、保存済みの写真の id。保存したときに消す(保存せずに閉じれば残る。#516)。 */
  removedPhotoIds?: string[];
}

// 下書き。写真は端末のDexieにあるので、下書きには「フォームを開いた時点で既にあった写真のid」だけを
// 持たせる(フォームを破棄するときに、今回追加した分だけを消すため)。
export interface Draft {
  step: Step;
  form: FormState;
  initialPhotoIds: string[];
}

export function emptyForm(recordDate: string, childId: string | null): FormState {
  return {
    id: crypto.randomUUID(),
    recordDate,
    childId,
    outcome: null,
    times: {},
    dinner: null,
    dinnerWhy: [],
    free: [],
    friend: [],
    trigger: [],
    behavior: [],
    response: [],
    responseEffect: null,
    body: [],
    memo: "",
  };
}

export function formFromRecord(record: LocalRecord): FormState {
  const times: FormState["times"] = {};
  // 廃止した節目(宿題終了・明日の準備完了)は読み込まない。帯の節目に残る旧い "HH:MM" は帯へ寄せる。
  for (const m of MILESTONES) {
    const value = normalizeMilestoneValue(m.key, record.times[m.key]);
    if (value) times[m.key] = value;
  }
  return {
    id: record.id,
    recordDate: record.recordDate,
    childId: record.childId ?? null,
    outcome: record.outcome,
    times,
    dinner: record.dinner,
    dinnerWhy: record.dinnerWhy,
    free: record.free,
    friend: record.friend,
    trigger: record.trigger,
    behavior: record.behavior,
    response: record.response,
    responseEffect: record.responseEffect,
    body: record.body,
    memo: record.memo ?? "",
  };
}

export function formToInput(form: FormState, userId: string | null): RecordFormInput {
  // 荒れの項目は、荒れた日だけ保存する。フォームの中では穏やかに戻しても覚えておく(荒れに戻せば元に戻る)が、
  // 画面に出ていない値を保存して傾向・CSV に数えないよう、保存するときに空にする(#561)。
  const rough = isRoughOutcome(form.outcome);
  return {
    id: form.id,
    recordDate: form.recordDate,
    childId: form.childId,
    userId,
    outcome: form.outcome,
    times: form.times,
    dinner: form.dinner,
    dinnerWhy: form.dinnerWhy,
    free: form.free,
    friend: form.friend,
    trigger: rough ? form.trigger : [],
    behavior: rough ? form.behavior : [],
    response: rough ? form.response : [],
    responseEffect: rough ? form.responseEffect : null,
    body: form.body,
    memo: form.memo.slice(0, MEMO_MAX_LENGTH),
  };
}

/**
 * 「前日と同じにする」: 前日の節目の時刻・自由時間を、今のフォームでまだ入れていない項目にだけ入れる
 * (入れたばかりの値を前日の値で消さない。#566)。変える項目が無ければ null。
 */
export function carryOverFromPrevious(form: FormState, previous: LocalRecord): Partial<FormState> | null {
  const prevTimes = formFromRecord(previous).times;
  const times = { ...form.times };
  let changed = false;
  for (const m of MILESTONES) {
    const value = prevTimes[m.key];
    if (value && !form.times[m.key]) {
      times[m.key] = value;
      changed = true;
    }
  }
  const patch: Partial<FormState> = {};
  if (changed) patch.times = times;
  if (form.free.length === 0 && previous.free.length > 0) patch.free = [...previous.free];
  return Object.keys(patch).length > 0 ? patch : null;
}
