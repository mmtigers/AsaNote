// 最初から入れる5項目(docs/SPEC.md §5)。足すのは本人が「入れる」を押したときだけ。
// 値は DB に入るので、チェックの文言を変えても、入れた後の行は変わらない。

export interface Preset {
  title: string;
  month: number;
  checks: string[];
}

export const PRESETS: readonly Preset[] = [
  { title: "大掃除", month: 12, checks: ["換気扇", "窓・サッシ", "お風呂", "キッチン", "玄関", "トイレ"] },
  { title: "年賀状", month: 12, checks: ["宛名の確認", "デザインを決める", "印刷", "投函"] },
  { title: "お花見", month: 4, checks: ["場所を決める", "お弁当", "レジャーシート"] },
  { title: "衣替え(春)", month: 4, checks: ["冬物をしまう", "春夏物を出す", "子どもの服のサイズ確認"] },
  { title: "衣替え(秋)", month: 10, checks: ["夏物をしまう", "秋冬物を出す", "子どもの服のサイズ確認"] },
];
