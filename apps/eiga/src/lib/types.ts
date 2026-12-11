// えいがノートの型(docs/SPEC.md §4・§8)。日付は "YYYY-MM-DD" の文字列で扱う。

/** 子どもに観せる時期。順番に意味がある(いつでも < 小学校 < … < 社会人)。 */
export const STAGES = ["any", "elem", "jhs", "hs", "univ", "adult"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  any: "いつでも",
  elem: "小学校",
  jhs: "中学校",
  hs: "高校",
  univ: "大学",
  adult: "社会人",
};

export type Place = "theater" | "home";
export type With = "alone" | "couple" | "family";

export const WITH_LABELS: Record<With, string> = { alone: "ひとりで", couple: "夫婦で", family: "家族みんなで" };
export const PLACE_LABELS: Record<Place, string> = { theater: "映画館", home: "家" };

export interface Child {
  id: string;
  name: string;
  /** 誕生日。無ければ「いつでも」扱い。 */
  birthDate: string | null;
}

export interface Movie {
  id: string;
  createdBy: string;
  title: string;
  genres: string[];
  releaseOn: string | null;
  recommendFamily: boolean;
  /** 子どもごとのオススメ。キーは child id、値は「いつ観るのがいい?」。 */
  kidRecommends: Record<string, Stage>;
  memo: string;
  createdAt: string;
}

export interface Watch {
  id: string;
  movieId: string;
  watchedOn: string;
  place: Place;
  venue: string;
  withWhom: With;
  /** 1(いまいち)〜3(よかった)。無ければ null。 */
  rating: 1 | 2 | 3 | null;
  kidsReaction: 1 | 2 | 3 | null;
  comment: string;
  createdBy: string;
  createdAt: string;
}
