"use client";

import { ds } from "@/lib/dates";
import { addEvent, removeEvent } from "@/lib/state";
import { currentState, updateState } from "@/lib/store";
import { today } from "./parts";
import { useShell } from "./shellContext";

/**
 * お手入れの「やった」: 今日の日付でお手入れを残し、サーバーへ送り終えたら、知らせに「取り消す」を数秒出す(#590・#708)。
 * 「取り消す」を押すと、足したできごとだけを消す(連続で押したときも、それぞれの知らせで、その1件を消す)。
 */
export function useDoCare(): (empId: string, careKey: string, label: string) => Promise<void> {
  const shell = useShell();
  return async (empId, careKey, label) => {
    let id = "";
    const saved = await updateState((s) => {
      const r = addEvent(s, { emp: empId, kind: "care", date: ds(today()), memo: null, amount: null, shop: null, careKey, warrantyUntil: null });
      id = r.event.id;
      return r.state;
    });
    if (!saved) return;
    shell.toast(`${label}、残しました`, {
      action: {
        label: "取り消す",
        onClick: () => {
          let exists = false;
          try {
            exists = currentState().events.some((e) => e.id === id);
          } catch {
            exists = false;
          }
          if (!exists) return;
          void updateState((s) => removeEvent(s, id), "取り消せませんでした").then((ok) => {
            if (ok) shell.toast("取り消しました");
          });
        },
      },
    });
  };
}
