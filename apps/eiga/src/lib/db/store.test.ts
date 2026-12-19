import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const state = vi.hoisted(() => ({ fake: null as unknown as { client: unknown } }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.fake.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { createMovie, rankKeyAt, validateMovie, validateWatch } from "./store";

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

describe("createMovie: 途中で失敗してからやり直す(#487)", () => {
  let fake: FakeSupabase;
  beforeEach(() => {
    fake = createFakeSupabase({
      tables: {
        eiga_movies: { keys: [["id"]], defaults: { created_by: () => "me" } },
        eiga_kid_recommends: { keys: [["movie_id", "child_id"]], refs: [{ column: "movie_id", table: "eiga_movies", to: "id", onDelete: "cascade" }] },
      },
    });
    state.fake = fake;
  });
  const input = { title: "星", genres: [], releaseOn: null, recommendFamily: true, kidRecommends: { c1: "any" as const }, memo: "" };

  it("オススメの書き込みで通信が切れたら、足した映画を消す。やり直すと、映画もオススメも1つずつになる", async () => {
    fake.failNext("eiga_kid_recommends", "insert");
    await expect(createMovie(input, "m1")).rejects.toBeTruthy();
    expect(fake.rows("eiga_movies")).toEqual([]);

    await expect(createMovie(input, "m1")).resolves.toBe("m1");
    expect(fake.rows("eiga_movies")).toHaveLength(1);
    expect(fake.rows("eiga_kid_recommends")).toEqual([{ movie_id: "m1", child_id: "c1", stage: "any" }]);
  });

  it("戻すのにも失敗して映画が残っていても、やり直しで二重にならない(オススメは入れ直す)", async () => {
    fake.failNext("eiga_kid_recommends", "insert", { afterWrite: true });
    fake.failNext("eiga_movies", "delete");
    await expect(createMovie(input, "m1")).rejects.toBeTruthy();
    expect(fake.rows("eiga_movies")).toHaveLength(1);

    await createMovie({ ...input, title: "星の旅", kidRecommends: { c2: "elem" } }, "m1");
    expect(fake.rows("eiga_movies")).toEqual([expect.objectContaining({ id: "m1", title: "星の旅" })]);
    expect(fake.rows("eiga_kid_recommends")).toEqual([{ movie_id: "m1", child_id: "c2", stage: "elem" }]);
  });
});
