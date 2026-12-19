import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { loadAll } from "./store";

describe("loadAll(#490)", () => {
  it("映画・オススメ・観た記録・ランキングが 1000 行を超えても、すべて返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1300; i++) {
      const id = `m${String(i).padStart(4, "0")}`;
      fake.rows("eiga_movies").push({ id, created_by: "me", title: id, genres: [], release_on: null, recommend_family: false, memo: "", created_at: "2026-01-01T00:00:00Z" });
      fake.rows("eiga_kid_recommends").push({ movie_id: id, child_id: "c1", stage: "any" });
      fake.rows("eiga_watches").push({ id: `w${i}`, movie_id: id, watched_on: "2026-01-01", place: "home", venue: "", with_whom: "alone", rating: null, kids_reaction: null, comment: "", created_by: "me", created_at: "2026-01-01T00:00:00Z" });
      fake.rows("eiga_rankings").push({ user_id: "me", movie_id: id, rank_key: 1300 - i });
    }
    state.client = fake.client;
    const data = await loadAll("me");
    expect(data.movies).toHaveLength(1300);
    expect(data.movies.filter((m) => m.kidRecommends.c1 === "any")).toHaveLength(1300);
    expect(data.watches).toHaveLength(1300);
    expect(data.rank).toHaveLength(1300);
    expect(data.rank[0]).toBe("m1299");
  });
});
