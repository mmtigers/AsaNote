import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "行った場所・行きたい場所を1か所ずつ残します",
    "地図で、行った都道府県や市区町村を見返します"
  ],
  "terms": [
    {
      "term": "行った",
      "meaning": "訪れた場所の記録"
    },
    {
      "term": "スタンプ",
      "meaning": "行った場所に残る印"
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
