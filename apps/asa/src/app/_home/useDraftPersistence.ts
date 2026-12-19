"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useToast } from "@note/core/platform/components/Toast";
import { clearDraft, saveDraft } from "./draftStorage";
import type { FormState, Step } from "./types";

interface Options {
  loaded: boolean;
  date: string;
  step: Step;
  form: FormState;
  childId: string | null;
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
export function useDraftPersistence({ loaded, date, step, form, childId, justSavedRef, isDirty }: Options) {
  const showToast = useToast();
  const prevStepRef = useRef<Step>(step);
  useEffect(() => {
    const prevStep = prevStepRef.current;
    prevStepRef.current = step;
    if (!loaded) return;
    if (step === "form") {
      saveDraft({ date, step, form, childId });
      return;
    }
    // ホームにいる間(日付の切り替えなど)は、残した下書きに触れない。フォームから戻った時だけ決める。
    if (prevStep !== "form") return;
    if (justSavedRef.current || !isDirty()) {
      clearDraft();
      return;
    }
    saveDraft({ date, step: "home", form, childId });
    showToast("入力途中の内容を下書きに残しました");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- フォームの内容・ステップが変わったときだけ動かす(関数と ref は毎回の値を読む)
  }, [loaded, step, form, date, childId]);
}
