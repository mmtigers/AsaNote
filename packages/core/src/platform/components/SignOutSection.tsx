"use client";

import { useState } from "react";
import { describeErrorForUser } from "../errors";
import { signOutThisDevice } from "../signOut";

const FAILED_MESSAGE = "ログアウトできませんでした。もう一度お試しください。";

/**
 * 設定 › アカウントの「ログアウト」(#486。以前は8つのノートに同じ部品が複製されていた)。
 * この端末(このノート)だけからログアウトする(signOutThisDevice)。ほかの端末・ほかのノートのログインは切らない。
 * ログアウトできたら、この端末に残っているもの(入力途中の下書きなど)を消して、最初の画面へ戻る(共有端末で次の人に見せないため)。
 * ログアウトできなかった(この端末のセッションが残っている)ときは、端末のデータは消さずに、失敗を出す。
 */
export function SignOutSection({
  description,
  clearThisDevice,
}: {
  /** ボタンの上の説明(何がサーバーに残り、何が消えるか)。アプリごとに違う。 */
  description: string;
  /** この端末に残っている、ログインしていた人のデータを消す(各アプリの clearThisDevice。退会と共通)。 */
  clearThisDevice: () => Promise<void>;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setSigningOut(true);
    setError(null);
    const result = await signOutThisDevice();
    if (!result.ok) {
      setError(describeErrorForUser(result.error, FAILED_MESSAGE));
      setSigningOut(false);
      return;
    }
    try {
      await clearThisDevice();
    } catch (e) {
      console.error(e);
    }
    window.location.replace("/");
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl bg-[var(--surface-2)] p-4">
      <h2 className="text-sm font-semibold text-[var(--sub)]">ログアウト</h2>
      <p className="text-xs leading-relaxed text-[var(--sub)]">{description}</p>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={signingOut}
        className="self-start rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-bold disabled:opacity-60"
      >
        {signingOut ? "ログアウトしています…" : "ログアウトする"}
      </button>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
    </section>
  );
}
