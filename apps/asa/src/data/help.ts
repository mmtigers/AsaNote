import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "朝、真ん中のボタンから今日のようすを選んで記録します",
    "一覧や統計で、あとから振り返ります"
  ],
  "terms": [
    {
      "term": "記録",
      "meaning": "その日の登校前後のようすを残したもの"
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
