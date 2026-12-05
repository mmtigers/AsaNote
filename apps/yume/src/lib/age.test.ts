import { describe, expect, it } from "vitest";
import { ageAt, formatAge } from "./age";

describe("ageAt", () => {
  it("満年齢と月数(誕生日の前日までは前の年齢)", () => {
    expect(ageAt("2021-08-20", "2026-08-19")).toEqual({ years: 4, months: 11 });
    expect(ageAt("2021-08-20", "2026-08-20")).toEqual({ years: 5, months: 0 });
  });

  it("生まれる前は null", () => {
    expect(ageAt("2021-08-20", "2021-08-19")).toBeNull();
  });
});

describe("formatAge", () => {
  it("「5歳」。誕生日が無ければ空文字", () => {
    expect(formatAge("2021-08-20", "2026-12-04")).toBe("5歳");
    expect(formatAge(null, "2026-12-04")).toBe("");
    expect(formatAge("2027-01-01", "2026-12-04")).toBe("");
  });
});
