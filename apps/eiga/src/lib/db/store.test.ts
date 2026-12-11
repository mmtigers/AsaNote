import { describe, expect, it } from "vitest";
import { rankKeyAt, validateMovie, validateWatch } from "./store";

describe("rankKeyAt", () => {
  it("空なら1、先頭なら先頭より小さく、末尾なら大きく、間なら真ん中", () => {
    expect(rankKeyAt([], 0)).toBe(1);
    expect(rankKeyAt([5, 7], 0)).toBe(4);
    expect(rankKeyAt([5, 7], 2)).toBe(8);
    expect(rankKeyAt([5, 7], 1)).toBe(6);
  });
});

describe("validateMovie", () => {
  const ok = { title: "星", genres: [], releaseOn: null, recommendFamily: false, kidRecommends: {}, memo: "" };
  it("題名が空ならエラー、あれば通る", () => {
    expect(validateMovie({ ...ok, title: "  " })).not.toBeNull();
    expect(validateMovie(ok)).toBeNull();
  });
});

describe("validateWatch", () => {
  const ok = { movieId: "m", watchedOn: "2026-12-01", place: "home" as const, venue: "", withWhom: "alone" as const, rating: null, kidsReaction: null, comment: "" };
  it("未来の日付はエラー", () => {
    expect(validateWatch({ ...ok, watchedOn: "2026-12-20" }, "2026-12-11")).not.toBeNull();
    expect(validateWatch(ok, "2026-12-11")).toBeNull();
  });
  it("日付の形が違うならエラー", () => {
    expect(validateWatch({ ...ok, watchedOn: "" }, "2026-12-11")).not.toBeNull();
  });
});
