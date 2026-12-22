"use client";

import Link from "next/link";
import { SettingsLegalSection } from "@note/core/platform/components/LegalLinks";
import { LoadingView } from "@note/core/platform/components/LoadingView";
import { FamilyView } from "@/components/FamilyView";
import { MembershipLoadError } from "@/components/MembershipLoadError";
import { SignOutButton } from "@/components/SignOutButton";
import { useMembership } from "@/lib/membership";

export default function FamilyPage() {
  const { state, refresh } = useMembership();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-8 pb-10">
      {/* 戻るは、記録・閲覧の画面と同じく見出しの上に置く(#537)。 */}
      <header className="flex flex-col gap-3">
        <Link href="/" className="inline-flex min-h-12 items-center self-start text-base text-[var(--accent-text)] underline underline-offset-2">
          ← ホームに戻る
        </Link>
        <h1 className="text-xl font-bold">家族</h1>
      </header>
      {state.status === "loading" && <LoadingView />}
      {/* 読み込めなかっただけの人に「まだ家族に参加していません」と出さない(#571)。 */}
      {state.status === "error" && <MembershipLoadError error={state.error} onRetry={refresh} />}
      {state.status === "member" ? (
        <>
          <FamilyView me={state.member} onChanged={refresh} />
          {/* ログアウトは、毎日使うホームではなくここに置く(押すと確認を出す。#532)。 */}
          <section aria-label="ログアウト" className="border-t border-[var(--line)] pt-4">
            <SignOutButton />
          </section>
        </>
      ) : (
        state.status !== "loading" &&
        state.status !== "error" && (
          <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-base leading-relaxed">
            {state.status === "signed-out" ? "ログインすると、家族のメンバーを確認できます。" : "まだ家族に参加していません。"}{" "}
            <Link href={state.status === "signed-out" ? "/login" : "/"} className="text-[var(--accent-text)] underline underline-offset-2">
              {state.status === "signed-out" ? "ログインする" : "ホームへ"}
            </Link>
          </p>
        )
      )}
      {/* おやノートには設定の画面が無いので、ログアウトと同じこの画面に置く。ログインしていなくても出す(#676)。 */}
      <SettingsLegalSection />
    </main>
  );
}
