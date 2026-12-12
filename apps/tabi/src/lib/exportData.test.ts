import { describe, expect, it } from "vitest";
import { exportText } from "./exportData";
import { place, visit } from "./testData";

describe("exportText", () => {
  it("自分の場所と、自分の記録だけを書き出す", () => {
    const mine = place({ id: "1", name: "姫路城", pref: "28", visits: [visit({ visitedOn: "2026-01-01", ratings: { me: 1 } }), visit({ visitedOn: "2026-02-01", createdBy: "other" })] });
    const theirs = place({ id: "2", name: "他人の場所", createdBy: "other" });
    const out = JSON.parse(exportText([mine, theirs], "me", new Date("2026-12-12T00:00:00Z")));
    expect(out.app).toBe("たびノート");
    expect(out.places).toHaveLength(1);
    expect(out.places[0].name).toBe("姫路城");
    expect(out.places[0].visits).toEqual([{ visitedOn: "2026-01-01", withWhom: [], memo: null, rating: 1, photos: 0 }]);
  });
});
