import {
  DINNER_OPTIONS,
  EFFECT_OPTIONS,
  OUTCOME_OPTIONS,
  isRoughOutcome,
  type DinnerState,
  type MilestoneKey,
  type Outcome,
  type ResponseEffect,
} from "@/constants/choices";
import { milestoneWhen } from "@/lib/timeBands";

export interface PreviewInput {
  outcome: Outcome | null;
  times: Partial<Record<MilestoneKey, string | null>>;
  dinner: DinnerState | null;
  dinnerWhy: readonly string[];
  free: readonly string[];
  friend: readonly string[];
  trigger: readonly string[];
  behavior: readonly string[];
  response: readonly string[];
  responseEffect: ResponseEffect | null;
  body: readonly string[];
  memo: string | null;
  photoCount: number;
}

const joinTags = (tags: readonly string[]) => tags.join("・");

/** 夕食の時刻("HH:MM")を日記文用に。ちょうどの時刻は「18時ごろ」、それ以外は「18:30ごろ」。読めない値は null。 */
function dinnerWhen(value: string | null | undefined): string | null {
  const m = value?.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hour = Number(m[1]);
  return m[2] === "00" ? `${hour}時ごろ` : `${hour}:${m[2]}ごろ`;
}

/**
 * 選んだ内容から日記に近い文章を作る(表示専用。保存はしない)。
 * 結果が未選択のときは null。エクスポートでも同じ関数を使う。
 * 文の順は1日の流れ(帰宅 → 宿題 → 夕食 → お風呂 → 自由時間・友達 → 荒れ → からだ → 消灯 → メモ)。
 * 入力した項目はすべて文に入れる(これまでの記録・ホーム・印刷で入力した内容を確かめられるように。#562)。
 */
export function buildRecordPreview(input: PreviewInput): string | null {
  const outcome = OUTCOME_OPTIONS.find((o) => o.value === input.outcome);
  if (!outcome) return null;

  const { times } = input;
  const parts: string[] = [`${outcome.phrase}。`];

  const arrive = milestoneWhen("arrive", times.arrive);
  if (arrive) parts.push(`${arrive}に帰宅。`);
  const hwStart = milestoneWhen("hwStart", times.hwStart);
  if (hwStart) parts.push(`宿題は${hwStart}に開始。`);

  const dinner = DINNER_OPTIONS.find((d) => d.value === input.dinner);
  const dinnerAt = dinnerWhen(times.dinner);
  if (dinner) {
    const why = input.dinnerWhy.length > 0 ? `(${joinTags(input.dinnerWhy)})` : "";
    parts.push(`夕食は${dinnerAt ? `${dinnerAt}、` : ""}${dinner.phrase}${why}。`);
  } else if (dinnerAt) {
    parts.push(`夕食は${dinnerAt}。`);
  }
  const bath = milestoneWhen("bath", times.bath);
  if (bath) parts.push(`お風呂は${bath}。`);
  if (input.free.length > 0) parts.push(`自由時間は「${joinTags(input.free)}」。`);
  if (input.friend.length > 0) parts.push(`友達: ${joinTags(input.friend)}。`);

  // 荒れの項目は、荒れた日だけ文章にする(穏やかな日に前の選択が残っていても出さない)。
  if (isRoughOutcome(outcome.value)) {
    if (input.trigger.length > 0) parts.push(`きっかけは「${joinTags(input.trigger)}」。`);
    if (input.behavior.length > 0) parts.push(`${joinTags(input.behavior)}があった。`);
    if (input.response.length > 0) {
      const effect = EFFECT_OPTIONS.find((e) => e.value === input.responseEffect);
      parts.push(`対応は「${joinTags(input.response)}」${effect ? `(${effect.phrase})` : ""}。`);
    }
  }

  if (input.body.length > 0) parts.push(`からだ: ${joinTags(input.body)}。`);
  if (input.photoCount > 0) parts.push(`写真${input.photoCount}枚。`);
  const bed = milestoneWhen("bed", times.bed);
  if (bed) parts.push(`${bed}に消灯。`);

  const memo = input.memo?.trim();
  if (memo) parts.push(memo);

  return parts.join("");
}
