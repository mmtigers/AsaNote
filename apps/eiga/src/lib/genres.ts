// ジャンル(docs/SPEC.md §3)。決まった9つから、1本にいくつでも付ける(自由入力にしない)。
export const GENRES = [
  "アクション",
  "コメディ",
  "ドラマ",
  "恋愛",
  "SF・ファンタジー",
  "ミステリー・サスペンス",
  "ホラー",
  "アニメ",
  "ドキュメンタリー",
] as const;
export type Genre = (typeof GENRES)[number];

export function isGenre(value: string): value is Genre {
  return (GENRES as readonly string[]).includes(value);
}

/** 画面に出す順(GENRES の順)に並べ、知らないジャンルは捨てる。 */
export function normalizeGenres(values: readonly string[]): Genre[] {
  return GENRES.filter((g) => values.includes(g));
}
