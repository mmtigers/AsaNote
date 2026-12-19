"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(ほかのノートと同じログイン)。補足の文言だけ、たびノートに合わせる。
export default function LoginPage() {
  return (
    <LoginView
      cooldown={otpCooldown}
      notePlacement="top"
      note="たびノートは、行った場所を家族と共有できるようサーバーに保存するので、ログインして使います。あさノート・よるノート・さくひんノート・ゆめノート・ごはんノート・いえノートと同じアカウントで使えます。"
    />
  );
}
