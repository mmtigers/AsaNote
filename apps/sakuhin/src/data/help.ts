import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "子どもが持ち帰った作品を写真で「収蔵」します",
    "ホームの美術館で、部屋(年度)ごとに額縁に入れて見返します"
  ],
  "terms": [
    {
      "term": "収蔵する",
      "meaning": "作品を写真で残して美術館に入れること"
    },
    {
      "term": "部屋",
      "meaning": "年度ごとに作品を分けたまとまり"
    }
  ],
  "trouble": [
    {
      "label": "家族の招待・グループ",
      "href": "/settings/family"
    },
    {
      "label": "ゴミ箱(削除した作品を戻す)",
      "href": "/settings/trash"
    },
    {
      "label": "アカウント・ログアウト",
      "href": "/settings/account"
    }
  ]
};
