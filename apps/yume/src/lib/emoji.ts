import { MAX_EMOJI_LENGTH } from "@/lib/dreams";

// 風船の絵の候補(docs/SPEC.md §6.3)。書いた言葉から、端末の中だけで選ぶ(外部には送らない)。

/** 言葉 → 絵。上にあるものほど先に候補に出す。 */
const KEYWORDS: readonly [readonly string[], string][] = [
  [["ディズニー", "テーマパーク", "遊園地", "ユニバ", "USJ"], "🏰"],
  [["ジェットコースター", "絶叫"], "🎢"],
  [["温泉", "銭湯", "サウナ"], "♨️"],
  [["ハワイ", "南国", "沖縄", "リゾート"], "🌺"],
  [["海外", "飛行機", "旅行", "旅"], "✈️"],
  [["海", "ビーチ", "海水浴", "サーフィン"], "🏖️"],
  [["水族館", "魚", "ダイビング", "シュノーケル"], "🐠"],
  [["動物園", "パンダ", "動物"], "🐼"],
  [["キャンプ", "テント", "グランピング"], "⛺"],
  [["山", "登山", "富士山", "ハイキング"], "⛰️"],
  [["雪", "スキー", "スノーボード", "雪まつり"], "⛄"],
  [["花火", "夏祭り", "祭り"], "🎆"],
  [["桜", "花見"], "🌸"],
  [["紅葉"], "🍁"],
  [["星", "流れ星", "天体", "プラネタリウム"], "🌠"],
  [["オーロラ"], "🌌"],
  [["電車", "新幹線", "鉄道"], "🚄"],
  [["車", "ドライブ"], "🚗"],
  [["船", "クルーズ"], "🛳️"],
  [["自転車", "サイクリング"], "🚲"],
  [["家", "引っ越し", "マイホーム", "住む"], "🏠"],
  [["結婚", "記念日", "周年", "指輪"], "💍"],
  [["誕生日", "お祝い", "パーティー"], "🎂"],
  [["食", "ごはん", "レストラン", "料理"], "🍽️"],
  [["寿司"], "🍣"],
  [["ラーメン"], "🍜"],
  [["ケーキ", "スイーツ", "お菓子"], "🍰"],
  [["ワイン", "お酒", "ビール"], "🍷"],
  [["コーヒー", "カフェ"], "☕"],
  [["本", "読書", "図書館"], "📚"],
  [["勉強", "資格", "試験", "学校"], "🎓"],
  [["英語", "語学", "留学"], "🗣️"],
  [["ピアノ", "楽器", "音楽", "ギター"], "🎹"],
  [["ライブ", "コンサート", "フェス"], "🎤"],
  [["映画"], "🎬"],
  [["絵", "美術館", "アート"], "🎨"],
  [["写真", "カメラ"], "📷"],
  [["サッカー"], "⚽"],
  [["野球"], "⚾"],
  [["マラソン", "ランニング", "走"], "🏃"],
  [["泳", "プール", "水泳"], "🏊"],
  [["釣り"], "🎣"],
  [["ゲーム"], "🎮"],
  [["犬"], "🐶"],
  [["猫"], "🐱"],
  [["庭", "畑", "家庭菜園", "ガーデニング"], "🌱"],
  [["買", "購入"], "🛍️"],
  [["貯金", "お金", "ボーナス"], "💰"],
  [["パソコン"], "💻"],
  [["スペイン"], "🇪🇸"],
  [["フランス", "パリ"], "🇫🇷"],
  [["イタリア"], "🇮🇹"],
  [["アメリカ"], "🇺🇸"],
  [["韓国"], "🇰🇷"],
  [["台湾"], "🇹🇼"],
];

/** 風船の絵の種類(足す・直す画面で、種類を選んでから絵を選ぶ)。 */
export interface EmojiCategory {
  id: string;
  name: string;
  emojis: readonly string[];
}

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  { id: "travel", name: "旅行", emojis: ["✈️", "🏖️", "🌺", "⛺", "⛰️", "⛄", "🚄", "🚗", "🛳️", "🗼", "🧳", "♨️", "🌸", "🍁", "🌠"] },
  { id: "food", name: "食べ物", emojis: ["🍽️", "🍣", "🍜", "🍰", "🍔", "🍕", "🍙", "🥩", "🍓", "🍦", "🍱", "🍳"] },
  { id: "drink", name: "飲み物", emojis: ["🍷", "🍺", "☕", "🍵", "🥂", "🍹", "🧋", "🍶", "🥤", "🍸"] },
  { id: "amusement", name: "アミューズメント", emojis: ["🏰", "🎢", "🎡", "🎠", "🎆", "🎤", "🎬", "🎮", "🎳", "🐼", "🐠", "🎣"] },
  { id: "shopping", name: "買い物", emojis: ["🛍️", "💰", "💍", "🎁", "👗", "💻", "🏠"] },
  { id: "learning", name: "学び", emojis: ["📚", "🎓", "🎹", "🎨", "📷", "🗣️"] },
  { id: "other", name: "その他", emojis: ["✨", "🎈", "🌈", "⭐", "❤️", "🎂", "⚽", "⚾", "🏃", "🏊", "🚲", "🐶", "🐱", "🌱"] },
];

/** 全部の絵(重複なし)。 */
export const EMOJI_LIST: readonly string[] = EMOJI_CATEGORIES.flatMap((c) => c.emojis);

/** 絵が入っている種類。どこにも無い絵(自由に入れた絵文字)は「その他」。 */
export function categoryOfEmoji(emoji: string | null): EmojiCategory {
  const first = EMOJI_CATEGORIES[0]!;
  const other = EMOJI_CATEGORIES[EMOJI_CATEGORIES.length - 1]!;
  if (!emoji) return first;
  return EMOJI_CATEGORIES.find((c) => c.emojis.includes(emoji)) ?? other;
}

/** 言葉に合うものが少ないときに足す、どれにでも合う絵。 */
const FALLBACK = ["✨", "🎈", "🌈", "⭐", "❤️"];

export const SUGGESTION_COUNT = 5;

/** 書いた言葉(タイトル・メモ)に合う絵の候補を、5つ。 */
export function suggestEmojis(text: string): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();
  for (const [words, emoji] of KEYWORDS) {
    if (words.some((w) => lower.includes(w.toLowerCase())) && !found.includes(emoji)) found.push(emoji);
  }
  for (const e of FALLBACK) {
    if (found.length >= SUGGESTION_COUNT) break;
    if (!found.includes(e)) found.push(e);
  }
  return found.slice(0, SUGGESTION_COUNT);
}

/**
 * 自由に入れた文字から、最初の1文字(絵文字は結合したもの全体)を取り出す。空なら null。
 * 結合文字を含む絵文字(家族・国旗など)も1つとして扱う。
 */
export function firstGrapheme(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let first = Array.from(text)[0] ?? "";
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segment = new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text)[Symbol.iterator]().next();
    if (!segment.done) first = segment.value.segment;
  }
  return first.length <= MAX_EMOJI_LENGTH ? first : null;
}
