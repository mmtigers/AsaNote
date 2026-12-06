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
    date: "2026-12-06",
    title: "いえノートを始めました",
    summary: "毎年くり返す家のことを、去年の記録から今年の段取りにするノートです。夫婦で同じ内容を見られます。",
    details: [
      "「毎年のこと」に、大掃除や年賀状、お花見、衣替えのような家のことを、月つきで足せます。最初に、よくある5つを入れることもできます",
      "それぞれにチェックとメモを持てます。新しい年になると、去年のチェックが今年のチェックとして、未チェックで写ります",
      "真ん中の「きょう」では、今月やることだけを見て、チェックを付けられます。まだ済んでいない前の月の分は、持ち越しに出ます",
      "項目を開くと、年を切り替えて、去年や一昨年のチェックとメモを見返せます",
      "ほかのノートと同じアカウントでログインし、家族のグループをそのまま使えます",
    ],
  },
];
