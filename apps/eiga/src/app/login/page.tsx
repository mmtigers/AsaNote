"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(ほかのノートと同じログイン)。補足の文言だけ、えいがノートに合わせる。
export default function LoginPage() {
  return (
    <LoginView
      cooldown={otpCooldown}
      notePlacement="top"
      note="えいがノートは、観たい映画と観た記録を家族と共有できるようサーバーに保存するので、ログインして使います。あさノート・よるノート・さくひんノート・ゆめノート・ごはんノート・いえノートと同じアカウントで使えます。"
    />
  );
}
