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
    date: "2026-12-04",
    title: "かでんノートができました",
    summary: "うちの家電が今月どれくらい働いてくれたかを眺めて、ねぎらうノートです。",
    details: [
      "きょう：きょうの主役と、今月のはたらき（目安）を一覧で見られます",
      "きろくする：がんばった・おやすみ・いいところ・ちょっと困ったを1タップで残せます",
      "ありがとう：家電が代わりにやってくれた家事の時間と金額を出し、家族に送る文章をコピーできます",
      "お手入れ：フィルター掃除などの時期が分かります",
      "記録はこのスマホの中だけに保存されます。設定から書き出し・読み込みができます",
    ],
  },
];
