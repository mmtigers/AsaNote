import type { Metadata } from "next";
import { ContactView } from "@note/core/platform/components/LegalPages";
import { legalProfile } from "@/lib/legalProfile";

export const metadata: Metadata = { title: "お問い合わせ | かざるノート" };

// 画面は @note/core。ログインしなくても読める。
export default function Page() {
  return <ContactView profile={legalProfile} />;
}
