"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth/AuthProvider";
import { usePendingSyncCount } from "@/lib/db/queries";

// 記録の画面と「試したこと」の画面のヘッダーに置く、ログイン状態の表示だけの部品(#532)。
// ログイン中のメールアドレスと未同期の件数、未ログインならログインへの入口を出す。
// ログアウトはログインし直す手間がかかるので、毎日使う画面には置かず、設定 › アカウント(AuthStatus)だけに置く。
export function LoginStatus() {
  const { session, loading } = useAuth();
  const pendingCount = usePendingSyncCount();

  if (loading) return null;

  if (!session) {
    return (
      <Link href="/login" className="text-xs text-[var(--accent-text)] underline underline-offset-2">
        ログインして家族と同期する
      </Link>
    );
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-xs text-[var(--sub)]">
      <span className="min-w-0 truncate">{session.user.email}</span>
      {!!pendingCount && <span className="whitespace-nowrap text-[var(--accent-text)]">未同期{pendingCount}件</span>}
    </div>
  );
}
