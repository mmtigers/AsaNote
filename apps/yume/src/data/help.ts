import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "「いつかやりたいこと」をメモして残します",
    "時期が来たら眺めて、叶ったら記録します"
  ],
  "terms": [
    {
      "term": "ゆめ",
      "meaning": "いつかやりたいことのメモ"
    },
    {
      "term": "叶った",
      "meaning": "やりたいことができた記録"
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
