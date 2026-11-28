import { describe, expect, it } from "vitest";
import { groupIntoRooms } from "./rooms";

const w = (id: string, madeOn: string, createdAt = "2026-01-01T00:00:00Z") => ({ id, madeOn, createdAt });

describe("groupIntoRooms", () => {
  it("年度ごとの部屋に分け、新しい年度から並べる。部屋の名前は学年で決まる", () => {
    const rooms = groupIntoRooms([w("a", "2025-09-20"), w("b", "2026-11-20"), w("c", "2026-04-01"), w("d", "2026-03-31")], "2021-08-20");
    expect(rooms.map((r) => [r.fiscalYear, r.name, r.works.map((x) => x.id)])).toEqual([
      [2026, "年中の部屋", ["b", "c"]],
      [2025, "年少の部屋", ["d", "a"]],
    ]);
  });

  it("同じ制作日なら、収蔵の新しい順", () => {
    const rooms = groupIntoRooms([w("old", "2026-05-01", "2026-05-01T09:00:00Z"), w("new", "2026-05-01", "2026-05-02T09:00:00Z")], null);
    expect(rooms[0]!.works.map((x) => x.id)).toEqual(["new", "old"]);
    expect(rooms[0]!.name).toBe("2026年度の部屋");
  });

  it("作品が無ければ部屋も無い", () => {
    expect(groupIntoRooms([], "2021-08-20")).toEqual([]);
  });
});
