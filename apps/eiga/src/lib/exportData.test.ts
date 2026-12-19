import { describe, expect, it } from "vitest";
import { exportText } from "./exportData";
import { KIDS, mkMovie, mkWatch } from "./fixtures";

const data = {
  movies: [
    mkMovie("1", { title: "星を数える人", genres: ["アニメ"], releaseOn: "2026-11-01", memo: "姉のおすすめ", recommendFamily: true, kidRecommends: { t: "elem", gone: "any" } }),
    mkMovie("2", { title: "まだ観ていない映画" }),
    mkMovie("3", { title: "家族が足した映画", createdBy: "u2" }),
  ],
  watches: [
    mkWatch("w2", "1", { watchedOn: "2026-12-01", place: "home", withWhom: "family", kidsReaction: 3 }),
    mkWatch("w1", "1", { watchedOn: "2026-11-03", place: "theater", venue: "駅前シネマ", rating: 3, comment: "泣いた" }),
    mkWatch("w3", "3", { watchedOn: "2026-12-05" }),
  ],
  rank: ["3", "1", "消えた映画"],
};

describe("exportText", () => {
  const out = JSON.parse(exportText(data, KIDS, "u1"));

  it("アプリ名と書き出した日時を持ち、お酒ノートの名残の drinks を持たない", () => {
    expect(out.app).toBe("えいがノート");
    expect(Number.isNaN(Date.parse(out.exportedAt))).toBe(false);
    expect(out).not.toHaveProperty("drinks");
  });

  it("自分が登録した映画を、観たい・観たの別とオススメ(子どもは名前)つきで書き出す", () => {
    expect(out.movies).toEqual([
      {
        title: "星を数える人",
        status: "観た",
        genres: ["アニメ"],
        releaseOn: "2026-11-01",
        memo: "姉のおすすめ",
        recommendFamily: true,
        kidRecommends: [{ child: "智矢", stage: "小学校" }],
      },
      { title: "まだ観ていない映画", status: "観たい", genres: [], releaseOn: null, memo: "", recommendFamily: false, kidRecommends: [] },
    ]);
  });

  it("観た記録を、観た日の古い順に題名と言葉で書き出す(家族の映画の記録も含む)", () => {
    expect(out.watches.map((w: { title: string }) => w.title)).toEqual(["星を数える人", "星を数える人", "家族が足した映画"]);
    expect(out.watches[0]).toEqual({
      title: "星を数える人",
      watchedOn: "2026-11-03",
      place: "映画館",
      venue: "駅前シネマ",
      withWhom: "自分で",
      rating: "😆 よかった",
      kidsReaction: null,
      comment: "泣いた",
    });
    expect(out.watches[1]).toMatchObject({ place: "家", withWhom: "家族で", kidsReaction: "夢中", rating: null });
  });

  it("ランキングを1位から順の題名で書き出す(見えない映画は飛ばす)", () => {
    expect(out.ranking).toEqual([
      { rank: 1, title: "家族が足した映画" },
      { rank: 2, title: "星を数える人" },
    ]);
  });

  it("何も無くても、空の一覧で書き出せる", () => {
    const empty = JSON.parse(exportText({ movies: [], watches: [], rank: [] }, [], "u1"));
    expect(empty).toMatchObject({ movies: [], watches: [], ranking: [] });
  });
});
