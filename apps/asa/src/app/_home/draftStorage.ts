import { DRAFT_STORAGE_KEY, notifyDraftChanged } from "@/lib/draft";
import type { Draft } from "./types";

// 記録の途中でタイムラインなど他の画面を見に行っても、戻ってきたときに入力が
// 消えていないようlocalStorageに一時保存する(保存が完了したら消す使い捨ての下書き)。
export function loadDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    // 記録フローが1ページ化される前の下書きは step が "result" / "reason" になっている。
    // 入力途中の内容を失わないよう、home 以外はすべて "form" として扱う。
    return { ...draft, step: (draft.step as string) === "home" ? "home" : "form" };
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft) {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    notifyDraftChanged();
  } catch {
    // プライベートブラウジング等で書き込めない場合はあきらめる(入力自体は継続できる)
  }
}

export function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    notifyDraftChanged();
  } catch {
    // 同上
  }
}

/**
 * 下書きが、この日付・この子どもの記録のものか(#552)。日付と子どもの両方が一致するときだけ、その画面へ戻す。
 * 子どもを持たない古い下書き(子どもを登録する前のものも)は、どの子のものか分からないので、子どもが1人以下の家庭でだけ一致とみなす。
 */
export function draftMatches(draft: Draft, date: string, childId: string | null, multipleChildren: boolean): boolean {
  if (draft.date !== date) return false;
  if (draft.childId == null) return !multipleChildren;
  return (draft.childId ?? null) === childId;
}
