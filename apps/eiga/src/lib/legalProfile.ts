import type { LegalProfile } from "@note/core/platform/legal";

// プライバシーポリシー・利用規約・お問い合わせに出す、このノートの違い(画面は @note/core の LegalPages)。
export const legalProfile: LegalProfile = {
  appName: "えいがノート",
  photos: false,
  usageStats: true,
  errorReports: true,
  placeSearch: false,
  selfAccountDeletion: true,
  pushNotifications: false,
  aiLiaisonMemo: false,
  healthInfo: false,
};
