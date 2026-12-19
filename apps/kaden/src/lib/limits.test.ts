// @vitest-environment node
//
// 画面・読み込みで使う範囲(limits.ts)が、サーバーの CHECK(supabase/schema.sql)と同じ値であることを確かめる(#482)。
// どちらかだけを変えると、画面では残せたように見えて、サーバーへの書き込みが失敗する。
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AMOUNT, APPLIANCE_YEAR, EVENT_DATE, WARRANTY_DATE, inDateRange, isRealDate, rangeLabel } from "./limits";

const SCHEMA = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../supabase/schema.sql"), "utf8");

function match(re: RegExp): [string, string] {
  const m = re.exec(SCHEMA);
  expect(m, `schema.sql に ${re} が見つかりません`).not.toBeNull();
  return [m![1]!, m![2]!];
}

describe("schema.sql の CHECK と同じ範囲", () => {
  it("できごとの日付", () => {
    expect(match(/\bdate date not null check \(date between '(\d{4}-\d{2}-\d{2})' and '(\d{4}-\d{2}-\d{2})'\)/)).toEqual([EVENT_DATE.min, EVENT_DATE.max]);
  });

  it("保証の期限", () => {
    expect(match(/warranty_until date check \(warranty_until is null or warranty_until between '(\d{4}-\d{2}-\d{2})' and '(\d{4}-\d{2}-\d{2})'\)/)).toEqual([
      WARRANTY_DATE.min,
      WARRANTY_DATE.max,
    ]);
  });

  it("家電がうちに来た年", () => {
    expect(match(/year integer not null check \(year between (\d+) and (\d+)\)/).map(Number)).toEqual([APPLIANCE_YEAR.min, APPLIANCE_YEAR.max]);
  });

  it("金額", () => {
    expect(match(/amount integer check \(amount is null or amount between (\d+) and (\d+)\)/).map(Number)).toEqual([AMOUNT.min, AMOUNT.max]);
  });
});

describe("日付の範囲", () => {
  it("暦にない日付は受け付けない", () => {
    expect(isRealDate("2024-02-29")).toBe(true);
    expect(isRealDate("2023-02-29")).toBe(false);
    expect(isRealDate("2023-13-01")).toBe(false);
    expect(isRealDate("2023-1-01")).toBe(false);
    expect(isRealDate("")).toBe(false);
  });

  it("両端は含み、外は受け付けない", () => {
    expect(inDateRange("2000-01-01", EVENT_DATE)).toBe(true);
    expect(inDateRange("2100-12-31", EVENT_DATE)).toBe(true);
    expect(inDateRange("1999-12-31", EVENT_DATE)).toBe(false);
    expect(inDateRange("2101-01-01", EVENT_DATE)).toBe(false);
    expect(inDateRange("2150-01-01", WARRANTY_DATE)).toBe(true);
    expect(inDateRange("2201-01-01", WARRANTY_DATE)).toBe(false);
  });

  it("知らせの文言", () => {
    expect(rangeLabel(EVENT_DATE)).toBe("2000年1月1日〜2100年12月31日");
  });
});
