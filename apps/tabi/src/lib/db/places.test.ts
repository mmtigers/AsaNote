import { describe, expect, it } from "vitest";
import { assemblePlaces } from "./places";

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
