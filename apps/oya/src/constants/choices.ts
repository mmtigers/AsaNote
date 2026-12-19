// 日々の記録の選択肢(SPEC §4.1)。値(英字のコード)は DB の check 制約(supabase/schema.sql の oya_records)と同じ。
// 画面の文言・並びはここだけで調整できる(値を変えるときは schema.sql も変える)。
// どの項目も null = 未入力で、選んだ値(「食べていない」「しなかった」など)とは区別する。

export type Meal = "ate" | "little" | "none";
export type Medication = "taken" | "not_taken" | "unsure";
export type Condition = "good" | "normal" | "bad";

export interface Choice<T> {
  value: T;
  label: string;
  /** ボタンの幅に収まらない長い文言の、見た目の改行位置(読み上げ・検索には label を使う)。 */
  lines?: readonly string[];
}

export const MEAL_CHOICES: readonly Choice<Meal>[] = [
  { value: "ate", label: "食べた" },
  { value: "little", label: "少し食べた" },
  { value: "none", label: "食べていない", lines: ["食べて", "いない"] },
];

export const MEDICATION_CHOICES: readonly Choice<Medication>[] = [
  { value: "taken", label: "飲んだ" },
  { value: "not_taken", label: "飲んでいない", lines: ["飲んで", "いない"] },
  // 「未確認」= 本人が飲んだかどうか分からない(「未入力」とは別。SPEC §4.1)。画面では短く「わからない」と出す。
  { value: "unsure", label: "わからない" },
];

export const CONDITION_CHOICES: readonly Choice<Condition>[] = [
  { value: "good", label: "よい" },
  { value: "normal", label: "ふつう" },
  { value: "bad", label: "わるい" },
];

/** 外出・買い物(した/しなかった)。 */
export const ACTIVITY_CHOICES: readonly Choice<boolean>[] = [
  { value: true, label: "した" },
  { value: false, label: "しなかった" },
];

/** 病院(行った/行かなかった。SPEC §4.1。#576)。値は外出・買い物と同じ true/false で、DB も変えない。 */
export const HOSPITAL_CHOICES: readonly Choice<boolean>[] = [
  { value: true, label: "行った" },
  { value: false, label: "行かなかった" },
];

export const MEMO_MAX_LENGTH = 2000;

export const MEAL_KEYS = ["breakfast", "lunch", "dinner"] as const;
export type MealKey = (typeof MEAL_KEYS)[number];
export const MEAL_LABELS: Record<MealKey, string> = { breakfast: "朝食", lunch: "昼食", dinner: "夕食" };

export const ACTIVITY_KEYS = ["wentOut", "shopping", "hospital"] as const;
export type ActivityKey = (typeof ACTIVITY_KEYS)[number];
export const ACTIVITY_LABELS: Record<ActivityKey, string> = { wentOut: "外出", shopping: "買い物", hospital: "病院" };
/** 項目ごとの選択肢(記録の画面と、家族が読む画面の両方で使う。#576)。 */
export const ACTIVITY_CHOICES_BY_KEY: Record<ActivityKey, readonly Choice<boolean>[]> = {
  wentOut: ACTIVITY_CHOICES,
  shopping: ACTIVITY_CHOICES,
  hospital: HOSPITAL_CHOICES,
};

/** 選んだ値の文言。null は「未入力」(家族向けの閲覧で、選んだ値と区別して出す)。 */
export function choiceLabel<T>(choices: readonly Choice<T>[], value: T | null): string {
  if (value === null) return "未入力";
  return choices.find((c) => c.value === value)?.label ?? "未入力";
}
