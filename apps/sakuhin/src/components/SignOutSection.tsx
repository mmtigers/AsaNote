"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// ログアウト。さくひんノートは作品をサーバーに保存するので、ログアウトしても作品は消えない。
// この端末に残る入力途中の作品・選んでいた子どもは消す(共有端末で次の人に見せないため)。
export function SignOutSection() {
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await getSupabaseClient().auth.signOut();
    } catch (error) {
      console.error(error);
      reportHandledError("auth/sign-out", error);
    } finally {
      await clearThisDevice();
      window.location.replace("/");
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl bg-[var(--surface-2)] p-4">
      <h2 className="text-sm font-semibold text-[var(--sub)]">ログアウト</h2>
      <p className="text-xs leading-relaxed text-[var(--sub)]">収蔵した作品はサーバーに残ります。この端末に残っている入力途中の作品は消えます。</p>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={signingOut}
        className="self-start rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-bold disabled:opacity-60"
      >
        {signingOut ? "ログアウトしています…" : "ログアウトする"}
      </button>
    </section>
  );
}
