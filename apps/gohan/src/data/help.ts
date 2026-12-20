import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "料理を作るたびに記録し、「ちょい変え」を残します",
    "図鑑で、作った回数やレベルを見返します"
  ],
  "terms": [
    {
      "term": "ちょい変え",
      "meaning": "いつもの作り方から変えたところ"
    },
    {
      "term": "図鑑",
      "meaning": "料理ごとの記録のまとまり"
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
