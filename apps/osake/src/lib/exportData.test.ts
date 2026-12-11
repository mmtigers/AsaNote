import { describe, expect, it } from "vitest";
import { exportText } from "./exportData";
import { drink, tasting } from "./testData";

describe("exportText", () => {
  it("アプリ名と書き出した日時を持つ。何もなければお酒は空", () => {
    const out = JSON.parse(exportText());
    expect(out.app).toBe("お酒ノート");
    expect(out.drinks).toEqual([]);
    expect(Number.isNaN(Date.parse(out.exportedAt))).toBe(false);
  });

  it("お酒ごとに記録をまとめる(写真の場所や ID は含めない)", () => {
    const d = drink({ id: "d1", name: "山のしずく" });
    const out = JSON.parse(exportText([d], [tasting("d1", { memo: "うまい" }), tasting("other")]));
    expect(out.drinks).toHaveLength(1);
    expect(out.drinks[0].name).toBe("山のしずく");
    expect(out.drinks[0].tastings).toHaveLength(1);
    expect(out.drinks[0].tastings[0].memo).toBe("うまい");
    expect(JSON.stringify(out)).not.toContain("photo");
  });
});
