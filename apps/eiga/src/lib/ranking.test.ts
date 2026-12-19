import { describe, expect, it } from "vitest";
import { answer, filterRanking, filterSummary, insertAt, isDone, isUnfiltered, midIndex, move, NO_FILTER, pruneRanking, questionsLeft, startInsert } from "./ranking";
import { mkMovie, mkWatch } from "./fixtures";

/** 「いまの並びのどこに入るか」を、好みの本当の位置 target(0始まり)で答え続けて決める。 */
function place(list: string[], target: number): { index: number; questions: number } {
  let s = startInsert(list);
  let questions = 0;
  while (!isDone(s)) {
    questions++;
    s = answer(s, target <= midIndex(s)); // 新しい映画が、真ん中以上によければ上へ
  }
  return { index: s.lo, questions };
}

describe("2択で順位を決める(二分探索)", () => {
  it("どの位置にも入り、10本なら4問・100本でも7問以内", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `m${i}`);
    for (let t = 0; t <= 10; t++) {
      const r = place(ten, t);
      expect(r.index).toBe(t);
      expect(r.questions).toBeLessThanOrEqual(4);
    }
    const hundred = Array.from({ length: 100 }, (_, i) => `m${i}`);
    for (const t of [0, 1, 50, 99, 100]) expect(place(hundred, t).questions).toBeLessThanOrEqual(7);
  });
  it("空の並びは問いなしで終わる", () => expect(isDone(startInsert([]))).toBe(true));
  it("あと何問くらい", () => {
    expect(questionsLeft(startInsert(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]))).toBe(4);
    expect(questionsLeft(startInsert([]))).toBe(0);
  });
  it("差し込み: 先頭・末尾・同じ映画は重ねない", () => {
    expect(insertAt(["a", "b"], "n", 0)).toEqual(["n", "a", "b"]);
    expect(insertAt(["a", "b"], "n", 2)).toEqual(["a", "b", "n"]);
    expect(insertAt(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
  });
});

describe("絞り込んだランキング", () => {
  const ms = new Map(
    [mkMovie("1", { genres: ["アニメ", "コメディ"] }), mkMovie("2", { genres: ["恋愛"] }), mkMovie("3", { genres: ["アニメ"] }), mkMovie("4", { genres: ["アニメ"] })].map((m) => [m.id, m]),
  );
  const ws = [
    mkWatch("a", "1", { watchedOn: "2026-03-01", place: "theater", withWhom: "family" }),
    mkWatch("b", "2", { watchedOn: "2025-11-20", withWhom: "couple" }),
    mkWatch("c", "3", { watchedOn: "2026-05-01", place: "theater" }),
    mkWatch("d", "4", { watchedOn: "2026-06-01" }), // 順位なし
  ];
  const order = ["1", "2", "3"];
  it("絞らなければ 全期間の順のまま、順位なしは別に", () => {
    expect(filterRanking(order, ms, ws, NO_FILTER)).toEqual({ ranked: ["1", "2", "3"], unranked: ["4"] });
  });
  it("ジャンル・どこで は組み合わせられ、同じ順のまま", () => {
    expect(filterRanking(order, ms, ws, { ...NO_FILTER, genre: "アニメ" }).ranked).toEqual(["1", "3"]);
    expect(filterRanking(order, ms, ws, { ...NO_FILTER, genre: "アニメ", place: "theater" })).toEqual({ ranked: ["1", "3"], unranked: [] });
    expect(filterRanking(order, ms, ws, { ...NO_FILTER, year: 2025 }).ranked).toEqual(["2"]);
    expect(filterRanking(order, ms, ws, { ...NO_FILTER, with: "family" }).ranked).toEqual(["1"]);
  });
  it("いつ・どこで・誰と は同じ記録で合うこと(別々の記録では合わない)", () => {
    const two = [mkWatch("x", "1", { watchedOn: "2025-01-01", place: "home" }), mkWatch("y", "1", { watchedOn: "2026-01-01", place: "theater" })];
    expect(filterRanking(["1"], ms, two, { ...NO_FILTER, year: 2025, place: "theater" }).ranked).toEqual([]);
    expect(filterRanking(["1"], ms, two, { ...NO_FILTER, year: 2026, place: "theater" }).ranked).toEqual(["1"]);
  });
  it("絞っていないかの判定", () => {
    expect(isUnfiltered(NO_FILTER)).toBe(true);
    expect(isUnfiltered({ ...NO_FILTER, year: 2026 })).toBe(false);
  });
});

describe("並べ替え・後始末", () => {
  it("▲▼は1つずつ。端では動かない", () => {
    expect(move(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(move(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(move(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
  });
  it("映画を消した・記録がなくなった映画はランキングから外す", () => {
    const ws = [mkWatch("a", "1"), mkWatch("b", "3")];
    expect(pruneRanking(["1", "2", "3", "9"], ws, new Set(["1", "2", "3"]))).toEqual(["1", "3"]);
  });
});

describe("絞り込みの要約(#613)", () => {
  it("選んだ条件だけを「・」でつなぐ", () => {
    expect(filterSummary({ year: 2026, genre: "アニメ", place: "theater", with: "all" })).toBe("2026年・アニメ・映画館");
    expect(filterSummary({ ...NO_FILTER, with: "family" })).toBe("家族で");
  });
  it("何も絞っていなければ空", () => {
    expect(filterSummary(NO_FILTER)).toBe("");
  });
});
