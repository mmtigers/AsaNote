import { describe, expect, it } from "vitest";
import { addDays } from "@note/core/platform/date";
import { canCreateFromQuery, defaultPlace, isShared, kidOk, normalizeTitle, pickRows, releaseDay, releaseState, wantCandidates, wantWithHint, wants } from "./movies";
import { KIDS, TODAY, mkMovie, mkWatch } from "./fixtures";

describe("観たい・観た", () => {
  it("記録が1つでもあれば観た、なければ観たい", () => {
    const ms = [mkMovie("1"), mkMovie("2")];
    expect(wants(ms, [mkWatch("w", "1")]).map((m) => m.id)).toEqual(["2"]);
  });
});

describe("公開中・もうすぐ公開", () => {
  const rel = (d: number) => releaseState({ releaseOn: addDays(TODAY, d) }, TODAY);
  it("公開日が今日以前で60日以内は公開中", () => {
    expect(rel(0)).toBe("now");
    expect(rel(-60)).toBe("now");
    expect(rel(-61)).toBeNull();
  });
  it("公開日が翌日から30日以内はもうすぐ公開", () => {
    expect(rel(1)).toBe("soon");
    expect(rel(30)).toBe("soon");
    expect(rel(31)).toBeNull();
  });
  it("公開日なしは null、公開日が1日目", () => {
    expect(releaseState({ releaseOn: null }, TODAY)).toBeNull();
    expect(releaseDay({ releaseOn: addDays(TODAY, -12) }, TODAY)).toBe(13);
  });
});

describe("家族に見える・子どもの時期", () => {
  it("家族にオススメ、または子どもへのオススメが1つ以上", () => {
    expect(isShared(mkMovie("1"))).toBe(false);
    expect(isShared(mkMovie("1", { recommendFamily: true }))).toBe(true);
    expect(isShared(mkMovie("1", { kidRecommends: { s: "any" } }))).toBe(true);
  });
  it("オススメの時期 ≦ いまの時期のときだけ", () => {
    const [t, s] = KIDS as [(typeof KIDS)[number], (typeof KIDS)[number]];
    const m = mkMovie("1", { kidRecommends: { t: "elem", s: "elem" } });
    expect(kidOk(m, t, TODAY)).toBe(true); // 智矢は小学校
    expect(kidOk(m, s, TODAY)).toBe(false); // 涼花はまだ いつでも
    expect(kidOk(mkMovie("2"), t, TODAY)).toBe(false); // オススメなし
  });
});

describe("観たいタブの候補", () => {
  const ms = [
    mkMovie("1", { genres: ["ミステリー・サスペンス"], kidRecommends: { t: "jhs" } }),
    mkMovie("2", { genres: ["アニメ"], recommendFamily: true, kidRecommends: { t: "any", s: "any" } }),
    mkMovie("3", { genres: ["コメディ"], recommendFamily: true, kidRecommends: { t: "elem", s: "elem" } }),
    mkMovie("4", { recommendFamily: true }),
    mkMovie("5", { genres: ["アニメ"], releaseOn: addDays(TODAY, -3) }),
    mkMovie("6", { releaseOn: addDays(TODAY, 5) }),
  ];
  const c = (w: "me" | "couple" | "family", genre = "all", watches = [mkWatch("w", "4")]) =>
    wantCandidates(ms, watches, { with: w, genre, children: KIDS, today: TODAY }).map((m) => m.id);
  it("自分で: 観たいすべて。公開中 → もうすぐ公開 → 新しい順", () => {
    expect(c("me")).toEqual(["5", "6", "3", "2", "1"]);
  });
  it("夫婦で: 家族にオススメだけ(観た映画は除く)", () => expect(c("couple")).toEqual(["3", "2"]));
  it("家族で: 子ども全員にオススメで、どの子もいまの時期に合うものだけ", () => expect(c("family")).toEqual(["2"]));
  it("ジャンルでさらに絞る。合うものがなければ空", () => {
    expect(c("me", "アニメ")).toEqual(["5", "2"]);
    expect(c("family", "ミステリー・サスペンス")).toEqual([]);
  });
  it("子どもがいなければ 家族で は観たいすべて", () => {
    expect(wantCandidates(ms, [], { with: "family", genre: "all", children: [], today: TODAY })).toHaveLength(6);
  });
});

describe("今日なに観た?の一覧", () => {
  const ms = [
    mkMovie("1", { title: "ねこの町内会" }),
    mkMovie("2", { title: "ねこと夏" }),
    mkMovie("3", { title: "ねこの王国", releaseOn: addDays(TODAY, -2) }),
    mkMovie("4", { title: "犬の島" }),
  ];
  const ws = [mkWatch("a", "1", { watchedOn: "2026-01-01" }), mkWatch("b", "1", { watchedOn: "2026-05-01" }), mkWatch("c", "4", { watchedOn: "2026-09-01" })];
  it("入力なしは観たいだけ(公開中が先)", () => {
    expect(pickRows(ms, ws, "", TODAY).map((r) => r.movie.id)).toEqual(["3", "2"]);
  });
  it("入力ありは 観たい(公開中が先)→ 観た(最後に観た日が新しい順)", () => {
    const rows = pickRows(ms, ws, "ね", TODAY);
    expect(rows.map((r) => [r.movie.id, r.kind])).toEqual([["3", "want"], ["2", "want"], ["1", "watched"]]);
    expect(rows[2]?.lastWatched).toBe("2026-05-01");
    expect(pickRows(ms, ws, "島", TODAY).map((r) => r.movie.id)).toEqual(["4"]);
  });
  it("同じ題名が無いときだけ はじめての映画として記録", () => {
    expect(canCreateFromQuery(ms, "犬の島")).toBe(false);
    expect(canCreateFromQuery(ms, "犬")).toBe(true);
    expect(canCreateFromQuery(ms, "  ")).toBe(false);
  });
});

describe("題名の表記ゆれ(#609)", () => {
  const ms = [mkMovie("1", { title: "SPY" }), mkMovie("2", { title: "ねこと 夏" }), mkMovie("3", { title: "ネコの島" })];
  it("全角・半角、大文字・小文字、空白をそろえる(かなはそろえない)", () => {
    expect(normalizeTitle("ＳＰＹ")).toBe("spy");
    expect(normalizeTitle(" Spy ")).toBe("spy");
    expect(normalizeTitle("ねこと　夏")).toBe("ねこと夏");
    expect(normalizeTitle("ｶﾞｯｺｳ")).toBe("ガッコウ");
    expect(normalizeTitle("ねこ")).not.toBe(normalizeTitle("ネコ"));
  });
  it("表記ゆれのある入力でも、登録済みの映画が候補に出る", () => {
    for (const q of ["ＳＰＹ", "spy", "Sp"]) expect(pickRows(ms, [], q, TODAY).map((r) => r.movie.id)).toEqual(["1"]);
    expect(pickRows(ms, [], "ねこと夏", TODAY).map((r) => r.movie.id)).toEqual(["2"]);
  });
  it("表記ゆれだけがちがう題名では はじめての映画として記録 を出さない", () => {
    expect(canCreateFromQuery(ms, "ＳＰＹ")).toBe(false);
    expect(canCreateFromQuery(ms, "spy")).toBe(false);
    expect(canCreateFromQuery(ms, "ねこと夏")).toBe(false);
    expect(canCreateFromQuery(ms, "ねこの島")).toBe(true);
  });
});

describe("観た記録の「どこで」の最初の選択(#606)", () => {
  it("公開中(公開日から60日以内)なら映画館", () => {
    expect(defaultPlace(mkMovie("1", { releaseOn: TODAY }), TODAY)).toBe("theater");
    expect(defaultPlace(mkMovie("1", { releaseOn: addDays(TODAY, -60) }), TODAY)).toBe("theater");
  });
  it("公開日がない・公開から日がたった・まだ公開前・新しく足す映画なら家", () => {
    expect(defaultPlace(mkMovie("1"), TODAY)).toBe("home");
    expect(defaultPlace(mkMovie("1", { releaseOn: addDays(TODAY, -61) }), TODAY)).toBe("home");
    expect(defaultPlace(mkMovie("1", { releaseOn: addDays(TODAY, 3) }), TODAY)).toBe("home");
    expect(defaultPlace(undefined, TODAY)).toBe("home");
  });
});

describe("観たいの「誰と」が0件・全件になる理由(#608)", () => {
  const ms = [mkMovie("1", { recommendFamily: true }), mkMovie("2")];
  const watchedRec = [mkWatch("a", "1")];
  it("夫婦で: 家族グループに入っていなければ、そのことを伝える", () => {
    expect(wantWithHint(ms, [], { with: "couple", inGroup: false, childCount: 2 })).toBe("couple-no-group");
  });
  it("夫婦で: 家族グループに入っていて、家族にオススメの観たい映画が無ければ、付け方を伝える", () => {
    expect(wantWithHint(ms, watchedRec, { with: "couple", inGroup: true, childCount: 0 })).toBe("couple-none");
  });
  it("家族で: お子さまが未登録なら、全件を出していることを伝える", () => {
    expect(wantWithHint(ms, [], { with: "family", inGroup: true, childCount: 0 })).toBe("family-no-kids");
  });
  it("条件を満たしているときは理由を出さない", () => {
    expect(wantWithHint(ms, [], { with: "couple", inGroup: true, childCount: 0 })).toBeNull();
    expect(wantWithHint(ms, [], { with: "family", inGroup: false, childCount: 1 })).toBeNull();
    expect(wantWithHint(ms, [], { with: "me", inGroup: false, childCount: 0 })).toBeNull();
  });
});
