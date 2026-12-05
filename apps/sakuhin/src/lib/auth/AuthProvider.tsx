"use client";

import type { ReactNode } from "react";
import { AuthProvider as CoreAuthProvider } from "@note/core/platform/auth";

// 認証の実装は @note/core/platform/auth(あさノート・よるノートと同じ Supabase のログイン)。
// さくひんノートは端末内に記録を持たない(作品はサーバーへ直接保存する。SPEC §7)ので、同期のコールバックは渡さない。
export { useAuth } from "@note/core/platform/auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  return <CoreAuthProvider>{children}</CoreAuthProvider>;
}
