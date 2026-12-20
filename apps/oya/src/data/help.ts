import type { HelpContent } from "@note/core/platform/components/HelpView";

// 設定 › 使い方の本文(#648)。基本の流れ・言葉の意味・困ったときの行き先。
export const helpContent: HelpContent = {
  "flow": [
    "毎日の様子を記録します",
    "家族は、その記録を見て見守ります"
  ],
  "terms": [
    {
      "term": "記録",
      "meaning": "その日の様子を残したもの"
    }
  ],
  "trouble": [
    {
      "label": "家族",
      "href": "/family"
    },
    {
      "label": "更新履歴",
      "href": "/updates"
    }
  ]
};
