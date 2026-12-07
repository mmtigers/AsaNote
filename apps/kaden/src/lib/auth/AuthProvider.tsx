"use client";

import type { ReactNode } from "react";
import { AuthProvider as CoreAuthProvider } from "@note/core/platform/auth";

// 認証の実装は @note/core/platform/auth(ほかのノートと同じ Supabase のログイン。SPEC §2・§11 K9)。
// かでんノートは家をサーバーへ直接保存する(src/lib/store.ts)ので、同期のコールバックは渡さない。
export { useAuth } from "@note/core/platform/auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  return <CoreAuthProvider>{children}</CoreAuthProvider>;
}
