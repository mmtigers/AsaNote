import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "飲んだお酒を1杯ずつ記録します",
    "「これまで」で種類・検索・飲んだ日から絞って見返します"
  ],
  "terms": [
    {
      "term": "これまで",
      "meaning": "飲んだお酒の一覧とカレンダー"
    },
    {
      "term": "検討中",
      "meaning": "まだ飲んでいない、気になるお酒の一覧"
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
