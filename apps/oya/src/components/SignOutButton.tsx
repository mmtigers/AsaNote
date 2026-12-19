"use client";

import { useState } from "react";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { describeServerError } from "@/lib/errors";
import { clearLastMembership } from "@/lib/membershipCache";
import { clearAllDrafts } from "@/lib/recordDraft";
import { db } from "@/lib/supabase";

// この端末のログイン(セッション)が消えたか。確かめられないときは「残っている」とみなす(ログインしたまま進めないため)。
async function deviceSessionIsGone(): Promise<boolean> {
  try {
    const { data, error } = await db().auth.getSession();
    return !error && !data.session;
  } catch {
    return false;
  }
}

// ログアウト。共有の端末で、前の人のログインや入力途中の記録(下書き)が、次の人に残らないようにする。
// 記録の正はサーバーなので、端末に残るのは下書きと、前回読み込めた所属の控え(#571)だけ。どちらも消す。
//
// この端末だけからログアウトする(scope: "local"。#486)。既定の global は、同じ人のほかの端末のログインも切るうえ、
// 通信できないと端末のログインを残したまま error を返す。local は通信の前に端末のログインを消す
// (@supabase/auth-js 2.120 の GoTrueClient._signOut)ので、通信できなくても、この端末からはログアウトできる。
// サーバー側の取り消しだけ失敗した(error が返った)ときも、端末のログインが消えていれば、成功として下書きを消す。
// 端末のログインが残っている(ログインしたまま)ときだけ、下書きは消さずに失敗を出す。
//
// ログインし直すにはメールに届く数字が要り、高齢の親には負担が大きいので、押したらまず確認を出す(#532)。
// 置き場所も、毎日使う親のホームではなく「家族」の画面の最後にしている(家族に入る前・読み込みに失敗したときだけホーム)。
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function signOut() {
    setBusy(true);
    setErrorMessage(null);
    try {
      let error: unknown = null;
      try {
        ({ error } = await db().auth.signOut({ scope: "local" }));
      } catch (thrown) {
        error = thrown;
      }
      if (error && !(await deviceSessionIsGone())) throw error;
      if (error) console.error(error);
      clearAllDrafts();
      clearLastMembership();
    } catch (error) {
      setErrorMessage(describeServerError(error, "ログアウトできませんでした。もう一度お試しください。"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={busy}
        className="self-start text-base text-[var(--sub)] underline underline-offset-2 disabled:opacity-60"
      >
        ログアウト
      </button>
      {errorMessage && <p role="alert" className="text-base text-[var(--danger)]">{errorMessage}</p>}
      <ConfirmDialog
        open={confirming}
        title="ログアウトしますか"
        message="ログアウトすると、もう一度使うときに、メールに届く数字でログインし直す必要があります。書きかけの記録(下書き)は消えます。"
        confirmLabel="ログアウトする"
        cancelLabel="やめる"
        tone="primary"
        size="base"
        onConfirm={() => {
          setConfirming(false);
          void signOut();
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
