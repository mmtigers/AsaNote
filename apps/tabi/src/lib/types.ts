// たびノートの型(docs/SPEC.md §4・§8)。DB の行の形は db/database.types.ts、ここは計算と画面で使う形。

/** 評価: 1 また行きたい / 2 ふつう / 3 もういい */
export type Rating = 1 | 2 | 3;

/** だれと */
export type WithWhom = "family" | "couple" | "self";

export type Visit = {
  id: string;
  placeId: string;
  createdBy: string;
  /** YYYY-MM-DD */
  visitedOn: string;
  withWhom: WithWhom[];
  childIds: string[];
  memo: string | null;
  /** user_id → 評価(人ごと) */
  ratings: Record<string, Rating>;
  photoPaths: string[];
};

export type Place = {
  id: string;
  createdBy: string;
  name: string;
  /** ISO 3166-1 の2文字。日本は JP */
  country: string;
  /** 都道府県 01〜47。日本のときだけ */
  pref: string | null;
  city: string | null;
  cityCode: string | null;
  gPlaceId: string | null;
  wanted: boolean;
  wantNote: string | null;
  shared: boolean;
  createdAt: string;
  visits: Visit[];
};

export const RATING_LABELS: Record<Rating, string> = {
  1: "また行きたい",
  2: "ふつう",
  3: "もういい",
};

export const WITH_WHOM_LABELS: Record<WithWhom, string> = {
  family: "家族みんな",
  couple: "夫婦",
  self: "自分ひとり",
};
