import { describe, expect, it } from "vitest";
import { toDrink, toTasting, type DrinkRow, type TastingRow } from "./drinks";

describe("toDrink / toTasting(DB の行 → 画面の値)", () => {
  it("お酒", () => {
    const row: DrinkRow = {
      id: "d1",
      created_by: "u1",
      kind: "wine",
      name: "丘の赤",
      wine_color: "red",
      origin_country: "250",
      origin_pref: null,
      origin_region: "ボルドー",
      shared: true,
      created_at: "2026-12-01T00:00:00Z",
    };
    expect(toDrink(row)).toEqual({
      id: "d1",
      kind: "wine",
      name: "丘の赤",
      wineColor: "red",
      origin: { country: "250", pref: null, region: "ボルドー" },
      shared: true,
      createdBy: "u1",
      createdAt: "2026-12-01T00:00:00Z",
    });
  });

  it("記録", () => {
    const row: TastingRow = {
      id: "t1",
      drink_id: "d1",
      created_by: "u1",
      tasted_on: "2026-12-05",
      rating: 1,
      body: 4,
      axis: 2,
      cups: 3,
      scene: "trip",
      memo: null,
      photo_path: null,
      created_at: "2026-12-05T10:00:00Z",
    };
    expect(toTasting(row)).toEqual({
      id: "t1",
      drinkId: "d1",
      createdBy: "u1",
      tastedOn: "2026-12-05",
      rating: 1,
      body: 4,
      axis: 2,
      cups: 3,
      scene: "trip",
      memo: null,
      photoPath: null,
      createdAt: "2026-12-05T10:00:00Z",
    });
  });
});
