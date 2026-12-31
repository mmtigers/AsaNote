import type { LegalProfile } from "@note/core/platform/legal";

// プライバシーポリシー・利用規約・お問い合わせに出す、このノートの違い(画面は @note/core の LegalPages)。
export const legalProfile: LegalProfile = {
  appName: "おやノート",
  photos: true,
  usageStats: false,
  errorReports: false,
  placeSearch: false,
  selfAccountDeletion: false,
  pushNotifications: false,
  aiLiaisonMemo: false,
  healthInfo: true,
};
