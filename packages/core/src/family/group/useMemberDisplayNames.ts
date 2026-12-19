"use client";

import { useEffect, useState } from "react";
import { reportHandledError } from "../../platform/clientErrors";

/**
 * 家族のメンバーの呼び名(user_id → 呼び名)を読み込む(#545)。設定 › 家族のメンバー一覧に渡す。
 * 呼び名の置き場所は、ゆめ・ごはん・いえ・お酒・えいが・たびはアプリごとの `<app>_user_settings`、あさ・よる・かざる・かでんは
 * 共通表 user_profiles(core の listSharedDisplayNames)。どちらも同じ家族のメンバーに読めるので、読み込み方はアプリが渡す。
 * key(ログイン中の人とグループ)が変わったら読み直す。読めなかったときは undefined のまま(メールアドレスで出す)。
 */
export function useMemberDisplayNames(load: () => Promise<Map<string, string>>, key: string | null): ReadonlyMap<string, string> | undefined {
  const [state, setState] = useState<{ key: string; names: ReadonlyMap<string, string> } | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    load().then(
      (names) => {
        if (active) setState({ key, names });
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("list/member-display-names", e);
      },
    );
    return () => {
      active = false;
    };
    // load は画面ごとに決まった関数を渡す(毎回の描画で作り直しても、読み直すのは key が変わったときだけ)。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state && state.key === key ? state.names : undefined;
}
