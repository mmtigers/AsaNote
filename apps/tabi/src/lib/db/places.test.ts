import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const state = vi.hoisted(() => ({ fake: null as unknown as { client: unknown } }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.fake.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { assemblePlaces, recordVisit } from "./places";

let fake: FakeSupabase;

const place = (id: string) => ({
  id, created_by: "u", name: id, country: "JP", pref: "13", city: null, city_code: null, g_place_id: null,
  wanted: false, want_note: null, shared: false, created_at: "2026-01-01T00:00:00Z",
});

describe("assemblePlaces", () => {
  it("記録・評価・子ども・写真を、場所と記録にぶら下げる(記録は新しい日が先)", () => {
    const out = assemblePlaces(
      [place("a"), place("b")],
      [
        { id: "v1", place_id: "a", created_by: "u", visited_on: "2026-01-01", with_whom: ["family"], memo: null },
        { id: "v2", place_id: "a", created_by: "u", visited_on: "2026-03-01", with_whom: [], memo: "x" },
      ],
      [
        { visit_id: "v2", user_id: "u", rating: 1 },
        { visit_id: "v2", user_id: "w", rating: 3 },
      ],
      [{ visit_id: "v1", child_id: "c1" }],
      [
        { visit_id: "v1", path: "p2", position: 1 },
        { visit_id: "v1", path: "p1", position: 0 },
      ],
    );
    expect(out.map((p) => p.id)).toEqual(["a", "b"]);
    expect(out[0]!.visits.map((v) => v.id)).toEqual(["v2", "v1"]);
    expect(out[0]!.visits[0]!.ratings).toEqual({ u: 1, w: 3 });
    expect(out[0]!.visits[1]!.childIds).toEqual(["c1"]);
    expect(out[0]!.visits[1]!.photoPaths).toEqual(["p1", "p2"]);
    expect(out[1]!.visits).toEqual([]);
  });
});

describe("recordVisit: 途中で失敗してからやり直す(#487)", () => {
  const spec = (userId: string) => ({
    tabi_places: { keys: [["id"]], defaults: { created_by: () => userId } },
    tabi_visits: {
      keys: [["id"]],
      defaults: { created_by: () => userId },
      refs: [{ column: "place_id", table: "tabi_places", to: "id", onDelete: "cascade" as const }],
    },
    tabi_visit_children: { keys: [["visit_id", "child_id"]], refs: [{ column: "visit_id", table: "tabi_visits", to: "id", onDelete: "cascade" as const }] },
    tabi_ratings: {
      keys: [["visit_id", "user_id"]],
      defaults: { user_id: () => userId },
      refs: [{ column: "visit_id", table: "tabi_visits", to: "id", onDelete: "cascade" as const }],
    },
  });
  const newPlace = { id: "p1", name: "水族館", gPlaceId: null, country: "JP", pref: "27", city: null, shared: true };
  const visit = { id: "v1", placeId: "p1", visitedOn: "2026-12-19", withWhom: ["family" as const], childIds: ["c1"], memo: "", rating: 1 as const };

  beforeEach(() => {
    fake = createFakeSupabase({ tables: spec("me") });
    state.fake = fake;
  });

  it("記録の書き込みで通信が切れたら、足した場所も消す。やり直すと、場所も記録も1つずつになる", async () => {
    fake.failNext("tabi_visits", "insert");
    await expect(recordVisit(newPlace, visit)).rejects.toBeTruthy();
    expect(fake.rows("tabi_places")).toEqual([]);

    await expect(recordVisit(newPlace, visit)).resolves.toEqual({ placeId: "p1", visitId: "v1" });
    expect(fake.rows("tabi_places").map((p) => p.id)).toEqual(["p1"]);
    expect(fake.rows("tabi_visits").map((v) => v.id)).toEqual(["v1"]);
    expect(fake.rows("tabi_visit_children")).toEqual([{ visit_id: "v1", child_id: "c1" }]);
    expect(fake.rows("tabi_ratings")).toEqual([expect.objectContaining({ visit_id: "v1", rating: 1 })]);
  });

  it("評価で失敗し、戻すのにも失敗した(場所・記録が残った)あとでも、やり直しで二重にならない", async () => {
    fake.failNext("tabi_ratings", "update");
    fake.failNext("tabi_visits", "delete");
    fake.failNext("tabi_places", "delete");
    await expect(recordVisit(newPlace, visit)).rejects.toBeTruthy();
    expect(fake.rows("tabi_places")).toHaveLength(1);
    expect(fake.rows("tabi_visits")).toHaveLength(1);

    await recordVisit({ ...newPlace, name: "海遊館" }, { ...visit, childIds: [] });
    expect(fake.rows("tabi_places")).toEqual([expect.objectContaining({ id: "p1", name: "海遊館" })]);
    expect(fake.rows("tabi_visits")).toHaveLength(1);
    expect(fake.rows("tabi_visit_children")).toEqual([]);
    expect(fake.rows("tabi_ratings")).toHaveLength(1);
  });

  it("場所の行は書けたのに応答だけ失われても、やり直しで同じ場所を使う", async () => {
    fake.failNext("tabi_places", "insert", { afterWrite: true });
    await expect(recordVisit(newPlace, visit)).rejects.toBeTruthy();
    await recordVisit(newPlace, visit);
    expect(fake.rows("tabi_places")).toHaveLength(1);
    expect(fake.rows("tabi_visits")).toHaveLength(1);
  });

  it("登録済みの場所への記録で失敗しても、場所は消さず、記録だけを戻す", async () => {
    fake.rows("tabi_places").push({ id: "known", name: "公園", created_by: "family" });
    fake.failNext("tabi_visit_children", "insert");
    await expect(recordVisit(null, { ...visit, placeId: "known" })).rejects.toBeTruthy();
    expect(fake.rows("tabi_places").map((p) => p.id)).toEqual(["known"]);
    expect(fake.rows("tabi_visits")).toEqual([]);

    await recordVisit(null, { ...visit, placeId: "known" });
    expect(fake.rows("tabi_visits")).toEqual([expect.objectContaining({ id: "v1", place_id: "known" })]);
  });
});
