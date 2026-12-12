import { describe, expect, it } from "vitest";
import { ageAt, formatAge } from "./age";

describe("age", () => {
  it("誕生日の前日は満年齢に入らず、当日から数える", () => {
    expect(ageAt("2020-05-10", "2026-05-09")).toBe(5);
    expect(ageAt("2020-05-10", "2026-05-10")).toBe(6);
  });
  it("誕生日より前の日は null", () => {
    expect(ageAt("2020-05-10", "2019-01-01")).toBeNull();
  });
  it("formatAge は「N歳」。誕生日なし・生まれる前は空", () => {
    expect(formatAge("2023-01-01", "2026-12-13")).toBe("3歳");
    expect(formatAge(null, "2026-12-13")).toBe("");
    expect(formatAge("2030-01-01", "2026-12-13")).toBe("");
  });
});
