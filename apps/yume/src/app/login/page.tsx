"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(ほかのノートと同じログイン)。補足の文言だけ、ゆめノートに合わせる。
export default function LoginPage() {
  return (
    <LoginView
      cooldown={otpCooldown}
      notePlacement="top"
      note="ゆめノートは、ゆめを家族で共有するためサーバーに保存するので、ログインして使います。あさノート・よるノート・かざるノートと同じアカウントで使えます。"
    />
  );
}
