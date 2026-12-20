import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "毎年くり返す家のことを項目にして、チェックします",
    "去年の記録とメモを見ながら、今年の段取りをします"
  ],
  "terms": [
    {
      "term": "毎年のこと",
      "meaning": "毎年くり返す家の項目"
    },
    {
      "term": "持ち越し",
      "meaning": "前の月から残っている項目"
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
