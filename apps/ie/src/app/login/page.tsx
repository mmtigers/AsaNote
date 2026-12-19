"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(ほかのノートと同じログイン)。補足の文言だけ、いえノートに合わせる。
export default function LoginPage() {
  return (
    <LoginView
      cooldown={otpCooldown}
      notePlacement="top"
      note="いえノートは、毎年のことを夫婦で共有するためサーバーに保存するので、ログインして使います。あさノート・よるノート・さくひんノート・ゆめノート・ごはんノートと同じアカウントで使えます。"
    />
  );
}
