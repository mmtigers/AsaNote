import { describe, expect, it } from "vitest";
import {
  AXIS,
  BODY,
  CUPS_APPROX,
  KINDS,
  LIKED,
  RATING_LABEL,
  STEPS,
  STEP_POSITION,
  isCups,
  isKind,
  isRating,
  isStep,
  stepOfPosition,
  tasteText,
} from "./kinds";

describe("kinds", () => {
  it("種類は4つで、種類ごとに5段階の言葉がある", () => {
    expect(KINDS).toEqual(["sake", "wine", "beer", "spirits"]);
    for (const k of KINDS) {
      expect(AXIS[k].steps).toHaveLength(5);
      expect(AXIS[k].ends).toHaveLength(2);
    }
    expect(BODY.steps).toHaveLength(5);
  });

  it("5段階は 10 / 30 / 50 / 70 / 90 に置かれ、位置から段階へ戻せる", () => {
    expect(STEPS.map((s) => STEP_POSITION[s])).toEqual([10, 30, 50, 70, 90]);
    for (const s of STEPS) expect(stepOfPosition(STEP_POSITION[s])).toBe(s);
    expect(stepOfPosition(0)).toBe(1);
    expect(stepOfPosition(100)).toBe(5);
    expect(stepOfPosition(39)).toBe(2);
    expect(stepOfPosition(41)).toBe(3);
  });

  it("記録の味を、入力と同じ言葉で出す", () => {
    expect(tasteText("sake", 4, 1)).toBe("やや辛口・飲みごたえ 軽い");
    expect(tasteText("wine", 3, 4)).toBe("すっぱさ ふつう・飲みごたえ ややしっかり");
    expect(tasteText("beer", 5, 5)).toBe("にがさ 強め・飲みごたえ しっかり");
    expect(tasteText("spirits", 1, 3)).toBe("香りのクセ ひかえめ・飲みごたえ ふつう");
  });

  it("杯数のめやすは 1 / 2.5 / 4", () => {
    expect([1, 2, 3].map((c) => CUPS_APPROX[c as 1 | 2 | 3])).toEqual([1, 2.5, 4]);
  });

  it("どうだった?は 1 = また飲みたい / 2 = ふつう / 3 = もういい", () => {
    expect(LIKED).toBe(1);
    expect(RATING_LABEL).toEqual({ 1: "また飲みたい", 2: "ふつう", 3: "もういい" });
  });

  it("値の検査", () => {
    expect(isKind("wine")).toBe(true);
    expect(isKind("juice")).toBe(false);
    expect(isStep(5)).toBe(true);
    expect(isStep(0)).toBe(false);
    expect(isStep(2.5)).toBe(false);
    expect(isRating(3)).toBe(true);
    expect(isRating(4)).toBe(false);
    expect(isCups(2)).toBe(true);
    expect(isCups("2")).toBe(false);
  });
});
