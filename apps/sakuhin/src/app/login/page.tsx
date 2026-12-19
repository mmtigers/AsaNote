"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(あさノート・よるノートと同じログイン)。補足の文言だけ、かざるノートに合わせる。
export default function LoginPage() {
  return (
    <LoginView
      cooldown={otpCooldown}
      notePlacement="top"
      note="かざるノートは、作品の写真をサーバーに保存するため、ログインして使います。ノートシリーズのほかのノートと同じアカウントで使えます。"
    />
  );
}
