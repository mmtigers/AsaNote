import { describe, expect, it } from "vitest";
import { ageAt, formatAge } from "./age";

describe("age(設定のお子さまに年齢を出す)", () => {
  it("誕生日の前日と当日", () => {
    expect(ageAt("2020-04-02", "2026-04-01")?.years).toBe(5);
    expect(formatAge("2020-04-02", "2026-04-02")).toBe("6歳");
  });
  it("誕生日が無い・未来なら空", () => {
    expect(formatAge(null, "2026-04-02")).toBe("");
    expect(formatAge("2027-01-01", "2026-04-02")).toBe("");
  });
});
