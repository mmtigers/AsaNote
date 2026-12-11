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
    title: "映画を登録して、観た記録とランキングを作れます",
    summary: "観たい映画を足し、観たら「きょう」から記録して、自分だけのランキングを作れるようになりました。",
    details: [
      "観たい・観た・ランキングで、映画を絞り込んだり、チケットの形で見返したりできます",
      "子どもごと・家族へのオススメを付けて、家族と共有できます",
      "設定から、お子さまの名前と誕生日を登録できます",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-12",
    title: "えいがノートを始めました",
    summary: "観たい映画をためて、観たら記録に残すノートです。いまは土台だけで、映画の登録や記録はこれから足します。",
    details: [
      "下のタブは、ランキング・観た・きょう・観たい・設定の5つです",
      "ほかのノートと同じアカウントでログインし、家族のグループをそのまま使えます",
    ],
  },
];
