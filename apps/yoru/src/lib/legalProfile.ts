import type { LegalProfile } from "@note/core/platform/legal";

// プライバシーポリシー・利用規約・お問い合わせに出す、このノートの違い(画面は @note/core の LegalPages)。
export const legalProfile: LegalProfile = {
  appName: "よるノート",
  photos: true,
  usageStats: true,
  errorReports: true,
  placeSearch: false,
  selfAccountDeletion: true,
  pushNotifications: true,
  aiLiaisonMemo: true,
  healthInfo: false,
};
