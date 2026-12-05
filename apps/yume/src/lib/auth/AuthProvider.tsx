"use client";

import type { ReactNode } from "react";
import { AuthProvider as CoreAuthProvider } from "@note/core/platform/auth";

// 認証の実装は @note/core/platform/auth(あさノート・よるノート・さくひんノートと同じ Supabase のログイン。SPEC §11 Y2)。
// ゆめノートはゆめをサーバーへ直接保存する(SPEC §9.3)ので、同期のコールバックは渡さない。
export { useAuth } from "@note/core/platform/auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  return <CoreAuthProvider>{children}</CoreAuthProvider>;
}
