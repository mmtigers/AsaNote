"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DELETE_CONFIRM_PHRASE, deleteMyAccount } from "../db/account";
import { getSupabaseClient } from "../../platform/supabase/client";
import { reportHandledError } from "../../platform/clientErrors";
import { userMessageOf } from "../../platform/errors";
import { notesDeletedWithAccount, type NoteAppId } from "../../platform/noteApps";

// 「退会」セクション(#290。各ノートの設定 › アカウントの最後)。アカウントと、同じアカウントで使う全ノートの記録をすべて消す。
// 元に戻せないので、消えるものを一覧で示し(消えるノートは名前を挙げて全部。#513)、確認の文言を入力してから押してもらう。
//
// 退会できたら、まずこの端末のデータ(IndexedDB・localStorage など。ログアウトと同じ)を消してから完了を伝える。
// 完了の表示を閉じずに画面を離れても、端末に記録が残らないようにするため。閉じたらサインアウトして最初の画面へ戻る。

// 退会の前の書き出しの案内。付け忘れを型で防ぐため、どちらか一方を必ず渡す(#513)。
// 書き出しの画面があるアプリは exportHref、無いアプリ(かざるノート)は noExportNote で、手元に残す方法を案内する。
type ExportGuide = { exportHref: string; noExportNote?: never } | { exportHref?: never; noExportNote: ReactNode };

type Props = ExportGuide & {
  // いま開いているノート。消えるノートの一覧(noteApps から作る。おやノートは別のアカウントなので除く)の先頭に出す(#513)。
  appId: NoteAppId;
  // 消えるノートの一覧の下に出す、このノートの補足(家族に残るもの・引き継がれるものなど)。無ければ出さない。
  note?: ReactNode;
  // 消えるものの一覧の項目(既定は「あなたが書いた記録とコメントは、パートナーの画面からも見えなくなります」)。
  // コメントが家族に残るアプリ(ゆめノート)が、実際の扱いに合わせて渡す。
  details?: ReactNode;
  // 退会の前に行う、この端末の準備(Push 購読の解除など。サーバーの行は退会で消えるので、失敗しても続ける)。
  prepare?: () => Promise<void>;
  // 退会できたあとに、この端末のデータを消す(ログアウトと同じ手順)。
  clearLocal: () => Promise<void>;
};

export function DeleteAccountSection({ appId, note, exportHref, noExportNote, details, prepare, clearLocal }: Props) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const deletedNotes = notesDeletedWithAccount(appId);

  async function remove() {
    setError(null);
    setDeleting(true);
    try {
      if (prepare) {
        try {
          await prepare();
        } catch (e) {
          console.error(e);
        }
      }
      await deleteMyAccount(confirm.trim());
    } catch (e) {
      setDeleting(false);
      // 英語の原文は画面に出さず、エラー報告に送る(#523)。
      reportHandledError("account/delete", e);
      setError(userMessageOf(e, "退会の処理に失敗しました"));
      return;
    }
    try {
      await clearLocal();
    } catch (e) {
      console.error(e);
    }
    setDeleting(false);
    setDone(true);
  }

  async function finish() {
    // アカウントはもう無いので、この端末のセッションだけを捨てる(サーバーへのサインアウトは要らない)。
    try {
      await getSupabaseClient().auth.signOut({ scope: "local" });
    } catch (e) {
      console.error(e);
    }
    window.location.replace("/");
  }

  if (done) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4" aria-labelledby="delete-account-heading" role="status">
        <h2 id="delete-account-heading" className="text-sm font-semibold">
          退会しました
        </h2>
        <p className="text-sm">
          アカウントと記録を削除し、この端末のデータも消しました。ご利用ありがとうございました。
        </p>
        <button
          type="button"
          onClick={() => void finish()}
          className="rounded-full bg-[var(--accent-strong)] py-2.5 text-sm font-semibold text-[var(--accent-ink)]"
        >
          閉じる
        </button>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading" className="text-sm font-semibold text-[var(--sub)]">
        退会
      </h2>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center self-start text-xs text-[var(--sub)] underline underline-offset-2">
          退会する(アカウントと記録をすべて削除)
        </button>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <p className="font-semibold text-[var(--danger)]">退会すると、次のものがすべて削除され、元に戻せません。</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>
              このアカウントで使っている、次のノートの記録と写真がすべて消えます: <strong>{deletedNotes.join("、")}</strong>
              {note && <p className="mt-1 text-[var(--sub)]">{note}</p>}
            </li>
            <li>{details ?? <>あなたが書いた記録とコメントは、パートナーの画面からも見えなくなります</>}</li>
            <li>通知の設定と、ログインのためのアカウント</li>
          </ul>
          <p className="text-xs text-[var(--sub)]">
            あなたが登録したお子さまは、同じグループのパートナーがいれば、パートナーに引き継がれます(パートナーの記録も残ります)。
            グループに1人だけのときは、お子さまも削除されます。
          </p>
          <div className="flex flex-col gap-1 text-xs">
            {exportHref ? (
              <p>
                残しておきたい記録は、先に
                <Link href={exportHref} className="underline underline-offset-2">
                  書き出し
                </Link>
                で保存してください。
              </p>
            ) : (
              <p>{noExportNote}</p>
            )}
            <p>ほかのノートの記録も残したいときは、それぞれのノートの設定から書き出してください。</p>
          </div>
          <label className="flex flex-col gap-1 text-xs">
            <span>確認のため「{DELETE_CONFIRM_PHRASE}」と入力してください</span>
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-base"
            />
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setConfirm("");
                setError(null);
              }}
              disabled={deleting}
              className="flex-1 rounded-full border border-[var(--line)] py-2.5 text-sm disabled:opacity-60"
            >
              やめる
            </button>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={deleting || confirm.trim() !== DELETE_CONFIRM_PHRASE}
              className="flex-1 rounded-full bg-[var(--danger)] py-2.5 text-sm font-semibold text-[var(--danger-ink)] disabled:opacity-50"
            >
              {deleting ? "削除しています…" : "退会する"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
