"use client";

import { LoginView } from "@note/core/platform/components/LoginView";
import { otpCooldown } from "@/lib/otpCooldown";

// 画面は @note/core(ほかのノートと同じログイン)。補足の文言だけ、かでんノートに合わせる。
export default function LoginPage() {
  return (
    <main className="view">
      <LoginView
        cooldown={otpCooldown}
        notePlacement="top"
        note="かでんノートは、家族で同じ家電の記録を見られるようにサーバーに保存するので、ログインして使います。あさノート・よるノートなど、ほかのノートと同じアカウントで使えます。この端末にこれまでの記録があれば、ログインしたときに引き継ぎます。"
      />
    </main>
  );
}
