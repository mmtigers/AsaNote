import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "家電ごとに、買った・お手入れした・壊れた・直したなどのできごとを残します",
    "履歴で、あとから見返します"
  ],
  "terms": [
    {
      "term": "できごと",
      "meaning": "買った・お手入れ・故障・修理・手放しなどの記録"
    },
    {
      "term": "お手入れ",
      "meaning": "掃除やフィルター交換などの手入れ"
    }
  ],
  "trouble": [
    {
      "label": "家族の招待・グループ",
      "href": "/settings/family"
    },
    {
      "label": "データの書き出し",
      "href": "/settings/data"
    },
    {
      "label": "アカウント・ログアウト",
      "href": "/settings/account"
    }
  ]
};
