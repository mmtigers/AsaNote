import type { Outcome } from "@/constants/choices";

export type Step = "home" | "form";

export interface FormState {
  id: string;
  outcome: Outcome | null;
  reasonTags: string[];
  departTime: string;
  memo: string;
  // 今日の体調(1〜5、5段階)。任意項目(#3-4)。未入力はnull。
  // 旧フォーム由来のフィールド。新しい記録フローでは編集しないが、既存記録が
  // 持っていれば保存時に消してしまわないよう、そのまま保持して積み戻す。
  wakeTime: string;
  wakeTags: string[];
  triggerTags: string[];
  responseTags: string[];
  companion: string;
  handoff: string;
}

export function emptyForm(): FormState {
  return {
    id: crypto.randomUUID(),
    outcome: null,
    reasonTags: [],
    departTime: "",
    memo: "",
    wakeTime: "",
    wakeTags: [],
    triggerTags: [],
    responseTags: [],
    companion: "",
    handoff: "",
  };
}

// 下書き。step が "form" なら記録の途中(開き直すと記録の画面へ戻る)。
// "home" なら、入力を変えたまま「もどる」で離れたもの(ホームに「続ける/捨てる」を出す。#514)。
export interface Draft {
  date: string;
  step: Step;
  form: FormState;
  /** どの子の記録か。古い下書きには無い(そのときは子どもを問わずに戻す)。 */
  childId?: string | null;
}
