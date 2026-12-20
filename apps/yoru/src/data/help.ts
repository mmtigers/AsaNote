import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "寝かしつけのあと、帰宅から就寝までのようすを記録します",
    "一覧や統計で、あとから振り返ります"
  ],
  "terms": [
    {
      "term": "記録",
      "meaning": "その日の夜のようすを残したもの"
    },
    {
      "term": "連絡メモ",
      "meaning": "園や学校へ伝えることの下書き"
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
