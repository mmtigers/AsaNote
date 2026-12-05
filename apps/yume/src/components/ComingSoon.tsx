"use client";

import { Skeleton } from "@note/core/components/Skeleton";
import { SignInPrompt } from "@/components/SignInPrompt";
import { useAuth } from "@/lib/auth/AuthProvider";

// 画面をこれから作るところに出す、ログインの案内と「準備中」の説明(SPEC §13 の 6 で、一覧と追加の画面に置き換える)。
export function ComingSoon({ signedOutMessage }: { signedOutMessage: string }) {
  const { session, loading } = useAuth();
  if (loading) return <Skeleton className="h-24 w-full rounded-2xl" />;
  if (!session) return <SignInPrompt message={signedOutMessage} />;
  return (
    <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-base leading-relaxed text-[var(--sub)]">
      ただいま準備中です。ゆめの一覧と、ゆめを足す画面を、これから作っていきます。家族とお子さま・自分の情報は、設定から登録できます。
    </p>
  );
}
