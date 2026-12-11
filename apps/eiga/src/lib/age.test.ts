import { describe, expect, it } from "vitest";
import { ageAt, fiscalYear, gradeLabel, nowStage, schoolAge } from "./age";

describe("年度と満年齢", () => {
  it("年度は4月始まり", () => {
    expect(fiscalYear("2026-03-31")).toBe(2025);
    expect(fiscalYear("2026-04-01")).toBe(2026);
  });
  it("誕生日の前は null、当日で上がる", () => {
    expect(ageAt("2020-03-01", "2020-02-28")).toBeNull();
    expect(ageAt("2020-03-01", "2026-02-28")).toBe(5);
    expect(ageAt("2020-03-01", "2026-03-01")).toBe(6);
  });
});

describe("いまの時期(その年度の4月1日時点の満年齢)", () => {
  const T = "2026-12-11";
  it.each([
    ["2020-03-01", "elem"], // 6歳
    ["2023-06-01", "any"], // 2歳
    ["2014-03-01", "jhs"], // 12歳
    ["2011-03-01", "hs"], // 15歳
    ["2008-03-01", "univ"], // 18歳
    ["2004-03-01", "adult"], // 22歳
  ])("%s → %s", (b, stage) => expect(nowStage(b, T)).toBe(stage));
  it("誕生日がなければ いつでも", () => expect(nowStage(null, T)).toBe("any"));
  it("4月1日生まれは早生まれの学年(4月2日〜翌年4月1日生まれが同じ学年)", () => {
    expect(schoolAge("2020-04-01", "2026-12-11")).toBe(6); // 早生まれ: 2026年度に6歳(小学1年生)
    expect(schoolAge("2020-04-02", "2026-12-11")).toBe(5); // 1つ下の学年(2027年度に小学1年生)
  });
  it("年度が変われば自動で進む", () => {
    expect(nowStage("2020-03-01", "2026-03-31")).toBe("any"); // 2025年度は5歳
    expect(nowStage("2020-03-01", "2026-04-01")).toBe("elem");
  });
  it("学年の表示", () => {
    expect(gradeLabel("2020-03-01", "2026-12-11")).toBe("小学1年生");
    expect(gradeLabel("2023-06-01", "2026-12-11")).toBe("2歳児");
    expect(gradeLabel(null, "2026-12-11")).toBe("");
  });
});
