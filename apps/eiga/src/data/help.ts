import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "観たい映画をためておきます",
    "観たら記録に残し、ランキングで見返します"
  ],
  "terms": [
    {
      "term": "観たい",
      "meaning": "これから観たい映画のリスト"
    },
    {
      "term": "観た",
      "meaning": "観終わった映画の記録"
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
