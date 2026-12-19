// 「飲みたい」に出す、まだ飲んでいない有名なお酒(docs/SPEC.md §5.5)。アプリが持つ固定のリスト。DB には持たない。
// 味のめやす(axis = 種類ごとの味、body = 飲みごたえ)は 1〜5。
import { KINDS, type Kind, type Step, type WineColor } from "./kinds";
import { JAPAN, SCOTLAND } from "./origins";
import { sortByPreference, type Preference } from "./taste";
import type { Drink, Origin } from "./types";

export type FamousDrink = {
  /** リストの中の番号(並びの基準。例 "sake-1") */
  id: string;
  kind: Kind;
  name: string;
  origin: Origin;
  axis: Step;
  body: Step;
  note: string;
  wineColor: WineColor | null;
};

type Row = [Kind, string, Partial<Origin>, Step, Step, string, WineColor?];

const jp = (pref: string): Partial<Origin> => ({ country: JAPAN, pref });
const at = (country: string, region?: string): Partial<Origin> => ({ country, region });

// 暫定の41本(中身と味のめやすは、使ってみて直す。SPEC §12)。
const ROWS: Row[] = [
  ["sake", "獺祭 純米大吟醸45", jp("35"), 2, 2, "華やかな香りで、すっと飲める"],
  ["sake", "久保田 千寿", jp("15"), 4, 2, "すっきりした淡麗辛口の定番"],
  ["sake", "八海山 特別本醸造", jp("15"), 4, 2, "クセが少なく、食事に合わせやすい"],
  ["sake", "十四代 本丸", jp("06"), 3, 3, "甘みと香りのバランスがよい"],
  ["sake", "新政 No.6", jp("05"), 2, 2, "やさしい甘みと酸味"],
  ["sake", "田酒 特別純米", jp("02"), 3, 4, "米のうまみがしっかり"],
  ["sake", "黒龍 いっちょらい", jp("18"), 3, 2, "おだやかな香りの吟醸酒"],
  ["sake", "而今 特別純米", jp("24"), 2, 3, "みずみずしい甘みと香り"],
  ["sake", "浦霞 禅", jp("04"), 3, 2, "やわらかく、なめらか"],
  ["sake", "菊正宗 上撰", jp("28"), 5, 4, "キレのある辛口"],
  ["wine", "モエ・エ・シャンドン ブリュット", at("250", "シャンパーニュ"), 4, 2, "お祝いの定番の泡", "sparkling"],
  ["wine", "ルイ・ジャド ブルゴーニュ ピノ・ノワール", at("250", "ブルゴーニュ"), 4, 2, "軽やかな赤", "red"],
  ["wine", "ウィリアム・フェーブル シャブリ", at("250", "ブルゴーニュ"), 5, 2, "きりっとした白", "white"],
  ["wine", "クラウディ・ベイ ソーヴィニヨン・ブラン", at("554", "マールボロ"), 5, 2, "さわやかな香りの白", "white"],
  ["wine", "マルケス・デ・リスカル レセルバ", at("724", "リオハ"), 3, 4, "まろやかな赤", "red"],
  ["wine", "ティニャネロ", at("380", "トスカーナ"), 3, 4, "しっかりした赤", "red"],
  ["wine", "カッシェロ・デル・ディアブロ カベルネ", at("152"), 2, 4, "手ごろで濃いめの赤", "red"],
  ["wine", "ドクター・ローゼン リースリング", at("276", "モーゼル"), 2, 2, "甘みと酸味が軽やかな白", "white"],
  ["wine", "オーパス・ワン", at("840", "ナパ"), 2, 5, "特別な日の濃厚な赤", "red"],
  ["wine", "ペンフォールズ グランジ", at("036", "バロッサ"), 2, 5, "力強い赤", "red"],
  ["beer", "サッポロ 生ビール黒ラベル", jp("01"), 3, 2, "すっきりした定番"],
  ["beer", "ヱビスビール", jp("13"), 3, 4, "麦のうまみがしっかり"],
  ["beer", "よなよなエール", jp("20"), 4, 3, "柑橘のような香り"],
  ["beer", "インドの青鬼", jp("20"), 5, 4, "にがみの強い IPA"],
  ["beer", "ヒューガルデン ホワイト", at("056"), 1, 2, "やわらかな白ビール"],
  ["beer", "シメイ ブルー", at("056"), 2, 5, "濃くて甘みのある修道院ビール"],
  ["beer", "ピルスナー・ウルケル", at("203"), 4, 3, "元祖ピルスナー"],
  ["beer", "ギネス", at("372"), 3, 4, "黒くてクリーミー"],
  ["beer", "ハイネケン", at("528"), 2, 2, "軽い飲み口"],
  ["beer", "コロナ・エキストラ", at("484"), 1, 1, "ライムを入れて軽く"],
  ["spirits", "ラフロイグ 10年", at(SCOTLAND, "アイラ"), 5, 4, "薬のような強いスモーキーさ"],
  ["spirits", "タリスカー 10年", at(SCOTLAND, "アイランズ"), 4, 4, "潮とスモーキー"],
  ["spirits", "グレンフィディック 12年", at(SCOTLAND, "スペイサイド"), 2, 2, "洋なしのような軽い香り"],
  ["spirits", "ザ・マッカラン 12年", at(SCOTLAND, "スペイサイド"), 2, 4, "シェリー樽の甘い香り"],
  ["spirits", "山崎", jp("27"), 3, 3, "華やかでバランスがよい"],
  ["spirits", "白州", jp("19"), 3, 2, "森のようなさわやかさ"],
  ["spirits", "シングルモルト余市", jp("01"), 4, 4, "力強いピートの香り"],
  ["spirits", "メーカーズマーク", at("840", "ケンタッキー"), 2, 3, "甘くやわらかなバーボン"],
  ["spirits", "ジェムソン", at("372"), 1, 2, "なめらかで軽い"],
  ["spirits", "森伊蔵", jp("46"), 4, 3, "芋の香りがやさしい芋焼酎"],
  ["spirits", "いいちこ", jp("44"), 1, 1, "すっきりした麦焼酎"],
];

function build(rows: readonly Row[]): FamousDrink[] {
  const counts = new Map<Kind, number>();
  return rows.map(([kind, name, o, axis, body, note, wineColor]) => {
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    return {
      id: `${kind}-${n}`,
      kind,
      name,
      origin: { country: o.country ?? null, pref: o.pref ?? null, region: o.region ?? null },
      axis,
      body,
      note,
      wineColor: wineColor ?? null,
    };
  });
}

export const FAMOUS_DRINKS: readonly FamousDrink[] = build(ROWS);

/** 「飲んだ」の判定に使う名前: 空白・全角半角の違い・大文字小文字は無視する。 */
export function normalizeName(name: string): string {
  return name.normalize("NFKC").replace(/\s/g, "").toLowerCase();
}

/** 自分が記録を付けたお酒の名前(正規化済み)。drinks は、自分が記録を付けたお酒だけを渡す。 */
export function drankNameSet(drinks: readonly Pick<Drink, "name">[]): Set<string> {
  return new Set(drinks.map((d) => normalizeName(d.name)));
}

export type FamousProgress = { drunk: number; total: number };

/** 「〇 / 〇本 飲んだ」(kind が "all" なら全種類)。 */
export function famousProgress(
  drank: ReadonlySet<string>,
  kind: Kind | "all",
  list: readonly FamousDrink[] = FAMOUS_DRINKS,
): FamousProgress {
  const target = list.filter((f) => kind === "all" || f.kind === kind);
  return { drunk: target.filter((f) => drank.has(normalizeName(f.name))).length, total: target.length };
}

export type FamousEntry = { drink: FamousDrink; near: boolean };

/** 好みに近い札を付ける本数。 */
export const NEAR_BADGES = 3;

/**
 * 「飲みたい」の一覧。自分がまだ記録していないものを、種類ごとにまとめて出す(すべて のとき)。
 * 種類の中は、その種類の好みがあれば好みに近い順(上位3本に near)、なければリストの順。
 */
export function famousToConsider(
  drank: ReadonlySet<string>,
  kind: Kind | "all",
  prefs: Partial<Record<Kind, Preference | null>>,
  list: readonly FamousDrink[] = FAMOUS_DRINKS,
): FamousEntry[] {
  const kinds = kind === "all" ? KINDS : [kind];
  const out: FamousEntry[] = [];
  for (const k of kinds) {
    const pref = prefs[k] ?? null;
    const left = list.filter((f) => f.kind === k && !drank.has(normalizeName(f.name)));
    sortByPreference(left, pref).forEach((drink, i) => out.push({ drink, near: pref !== null && i < NEAR_BADGES }));
  }
  return out;
}
