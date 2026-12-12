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
    version: "0.1.0",
    date: "2026-12-12",
    title: "たびノートがはじまりました 〜うちのスタンプ帳〜",
    summary: "行った場所をスタンプにして残し、家族と見られるノートです。",
    details: [
      "「記録」から、行った場所・日・誰と・ひとこと・写真・評価を残せます",
      "「行った」で、行った都道府県が地図に色づきます。地方で絞って一覧も見られます",
      "「スタンプ帳」で、都道府県の枠が埋まっていきます。サービスエリア・工場見学のコレクションと、年ごとの帳、称号もあります",
      "「行きたい」に旗を立てて、家族みんなで見られます。行ったら「✓ 行った」で記録へ",
      "場所ごとに「家族にも見せる」を選べます。家族の評価は人ごとに残ります",
    ],
  },
];
