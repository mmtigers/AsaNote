import type { Metadata } from "next";
import { PrivacyPolicyView } from "@note/core/platform/components/LegalPages";
import { legalProfile } from "@/lib/legalProfile";

export const metadata: Metadata = { title: "プライバシーポリシー | かでんノート" };

// 画面は @note/core。ログインしなくても読める。
export default function Page() {
  return <PrivacyPolicyView profile={legalProfile} />;
}
