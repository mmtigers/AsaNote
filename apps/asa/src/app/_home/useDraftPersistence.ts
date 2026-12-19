"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useToast } from "@note/core/platform/components/Toast";
import { clearDraft, draftMatches, loadDraft, saveDraft } from "./draftStorage";
import type { FormState, Step } from "./types";

interface Options {
  loaded: boolean;
  date: string;
  step: Step;
  form: FormState;
  childId: string | null;
  /** 子どもが2人以上の家庭か(子どもを持たない古い下書きが、この画面のものかの判定に使う。#552)。 */
  multipleChildren?: boolean;
  /** 保存してホームへ戻ったところか(そのときは下書きを消す)。 */
  justSavedRef: RefObject<boolean>;
  /** 読み込んだときから入力を変えたか。 */
  isDirty: () => boolean;
}

// 記録フォームにいる間は、入力内容を下書きとして保存し続ける。
// フォームからホームへ戻ったとき:
// - 保存したあと・何も変えていないときは、下書きを消す。
// - 入力を変えたまま「もどる」(端末の戻るも)で離れたときは、下書きを残し(step を "home" にする)、
//   ホームに「続ける/捨てる」を出す(#514。以前はここで消していて、戻るだけで入力が失われた)。
// 下書きは1つしか持てない。別の日・別の子の入力途中が残っている間(記録の画面に「そちらを開く/捨てる」を出す)は、
// それを黙って上書き・削除しない(#552。以前は、別の子の記録を開いただけで、その子の入力途中が上書きされた)。
export function useDraftPersistence({ loaded, date, step, form, childId, multipleChildren = false, justSavedRef, isDirty }: Options) {
  const showToast = useToast();
  const prevStepRef = useRef<Step>(step);
  // 日付・子どもを切り替えた直後は、form はまだ前の記録の内容。読み込み直す前に新しい日付・子どもの下書きとして書かない。
  const prevKeyRef = useRef(`${date}:${childId ?? ""}`);
  useEffect(() => {
    const prevStep = prevStepRef.current;
    prevStepRef.current = step;
    const key = `${date}:${childId ?? ""}`;
    const keyChanged = prevKeyRef.current !== key;
    prevKeyRef.current = key;
    if (!loaded) return;
    // いまの記録の画面が書いている下書きか。別の日・別の子の入力途中や、「もどる」で残した下書きなら、
    // 利用者が「そちらを開く/捨てる」を選ぶまで、黙って上書き・削除しない(#552)。
    const stored = loadDraft();
    const othersDraft = stored !== null && !(stored.step === "form" && draftMatches(stored, date, childId, multipleChildren));
    if (step === "form") {
      if (keyChanged || othersDraft) return;
      saveDraft({ date, step, form, childId });
      return;
    }
    // ホームにいる間(日付の切り替えなど)は、残した下書きに触れない。フォームから戻った時だけ決める。
    if (prevStep !== "form") return;
    if (justSavedRef.current || !isDirty()) {
      if (!othersDraft) clearDraft();
      return;
    }
    if (othersDraft) {
      showToast("ほかの入力途中があるため、この入力は下書きに残していません");
      return;
    }
    saveDraft({ date, step: "home", form, childId });
    showToast("入力途中の内容を下書きに残しました");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- フォームの内容・ステップが変わったときだけ動かす(関数と ref は毎回の値を読む)
  }, [loaded, step, form, date, childId, multipleChildren]);
}
