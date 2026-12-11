import { describe, expect, it } from "vitest";
import { exportText } from "./exportData";

describe("exportText", () => {
  it("アプリ名と書き出した日時を持つ(映画と観た記録は、これから足す)", () => {
    const out = JSON.parse(exportText());
    expect(out.app).toBe("えいがノート");
    expect(out.drinks).toEqual([]);
    expect(Number.isNaN(Date.parse(out.exportedAt))).toBe(false);
  });
});
