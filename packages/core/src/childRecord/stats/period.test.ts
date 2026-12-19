import { describe, expect, it } from "vitest";
import { filterRecordsByPeriod, statsPeriodLabel, statsPeriodStart } from "./period";

// #546: 傾向の期間の切り替え。
const rec = (recordDate: string) => ({ id: recordDate, recordDate });

describe("statsPeriodStart", () => {
  it("今日を含めて数える(直近30日は今日と、その前の29日)", () => {
    expect(statsPeriodStart("30d", "2026-12-19")).toBe("2026-11-20");
    expect(statsPeriodStart("90d", "2026-12-19")).toBe("2026-09-21");
    expect(statsPeriodStart("all", "2026-12-19")).toBeNull();
  });
});

describe("filterRecordsByPeriod", () => {
  const records = [rec("2026-12-19"), rec("2026-11-20"), rec("2026-11-19"), rec("2026-09-21"), rec("2026-09-20"), rec("2025-01-01")];

  it("30日を選ぶと、30日より前の記録は入らない", () => {
    expect(filterRecordsByPeriod(records, "30d", "2026-12-19").map((r) => r.recordDate)).toEqual(["2026-12-19", "2026-11-20"]);
  });

  it("90日を選ぶと、90日より前の記録は入らない", () => {
    expect(filterRecordsByPeriod(records, "90d", "2026-12-19").map((r) => r.recordDate)).toEqual([
      "2026-12-19",
      "2026-11-20",
      "2026-11-19",
      "2026-09-21",
    ]);
  });

  it("すべてなら、そのまま返す", () => {
    expect(filterRecordsByPeriod(records, "all", "2026-12-19")).toBe(records);
  });

  it("月・年をまたいでも暦で数える", () => {
    expect(filterRecordsByPeriod([rec("2026-12-03"), rec("2026-12-02")], "30d", "2027-01-01").map((r) => r.recordDate)).toEqual(["2026-12-03"]);
  });
});

describe("statsPeriodLabel", () => {
  it("期間の名前", () => {
    expect(statsPeriodLabel("30d")).toBe("直近30日");
    expect(statsPeriodLabel("90d")).toBe("直近90日");
    expect(statsPeriodLabel("all")).toBe("すべての期間");
  });
});
