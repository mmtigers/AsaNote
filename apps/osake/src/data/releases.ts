export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  summary: string;
  details: string[];
}

// 新しい順に追加していく。先頭(releases[0])が最新版として扱われる。
// ユーザーに見える変更を入れるときは、ここに追加して package.json / package-lock.json の
// version も同じ値に上げる(CIの Release notes check が検査する)。
export const releases: ReleaseNote[] = [
  {
    version: "0.2.0",
    date: "2026-12-12",
    title: "お酒を記録できるようになりました",
    summary: "飲んだお酒を1杯ずつ記録して、好みの地図で見られるようになりました。",
    details: [
      "「きろくする」で、名前・評価・飲みごたえ・味・量・ひとことを残せます",
      "「また飲みたい」が3つたまると、好みの地図に自分の好みの円が出ます",
      "ホームの地図で、いちばん好みに近いお酒もわかります",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-12",
    title: "お酒ノートを始めました",
    summary: "飲んだお酒を1杯ずつ残して、自分の好みが見えてくるノートです。いまは土台だけで、記録の入力はこれから足します。",
    details: [
      "下のタブは、これまで・好み・きろくする・検討中・設定の5つです",
      "ほかのノートと同じアカウントでログインし、家族のグループをそのまま使えます",
    ],
  },
];
