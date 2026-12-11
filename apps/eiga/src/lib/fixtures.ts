import type { Child, Movie, Watch } from "./types";

export const mkMovie = (id: string, o: Partial<Movie> = {}): Movie => ({
  id,
  createdBy: "u1",
  title: id,
  genres: [],
  releaseOn: null,
  recommendFamily: false,
  kidRecommends: {},
  memo: "",
  createdAt: `2026-01-${id.padStart(2, "0").slice(-2)}`,
  ...o,
});

export const mkWatch = (id: string, movieId: string, o: Partial<Watch> = {}): Watch => ({
  id,
  movieId,
  watchedOn: "2026-06-01",
  place: "home",
  venue: "",
  withWhom: "alone",
  rating: null,
  kidsReaction: null,
  comment: "",
  createdBy: "u1",
  createdAt: "2026-06-01T00:00:00Z",
  ...o,
});

// 見本: 智矢=小学校(2020-03生まれ)、涼花=いつでも(2023-06生まれ)。今日は 2026-12-11(2026年度)。
export const TODAY = "2026-12-11";
export const KIDS: Child[] = [
  { id: "t", name: "智矢", birthDate: "2020-03-01" },
  { id: "s", name: "涼花", birthDate: "2023-06-01" },
];
