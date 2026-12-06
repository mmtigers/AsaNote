import { describe, expect, it } from "vitest";
import {
  carriedOver,
  checksOf,
  cleanText,
  formatDay,
  isComplete,
  lastYearDoneDate,
  progressOf,
  sortItems,
  thisMonthItems,
  totalProgress,
  yearsOf,
  type Check,
  type Item,
} from "./progress";

let n = 0;
function ck(itemId: string, year: number, sort: number, doneOn: string | null = null): Check {
  return { id: `c${n++}`, itemId, year, text: `t${sort}`, sort, doneOn, doneBy: null };
}
function item(id: string, month: number, checks: Check[], memos: Record<number, string> = {}): Item {
  return { id, title: id, month, checks, memos };
}

describe("progress", () => {
  const a = item("a", 12, [ck("a", 2026, 1, "2026-12-01"), ck("a", 2026, 0), ck("a", 2025, 0, "2025-12-20"), ck("a", 2025, 1, "2025-12-28")]);

  it("その年のチェックを並び順で返す", () => {
    expect(checksOf(a, 2026).map((c) => c.sort)).toEqual([0, 1]);
  });
  it("進み具合は、その年の済み/全部", () => {
    expect(progressOf(a, 2026)).toEqual({ done: 1, total: 2 });
    expect(progressOf(a, 2024)).toEqual({ done: 0, total: 0 });
  });
  it("そろった項目は、1つ以上あり全部済み", () => {
    expect(isComplete(a, 2025)).toBe(true);
    expect(isComplete(a, 2026)).toBe(false);
    expect(isComplete(a, 2024)).toBe(false);
  });
  it("去年に済ませた日は、去年がそろっているときだけ、いちばん遅い日", () => {
    expect(lastYearDoneDate(a, 2026)).toBe("2025-12-28");
    expect(lastYearDoneDate(a, 2025)).toBeNull();
  });
  it("記録のある年は新しい順で、今年を必ず含む", () => {
    expect(yearsOf(item("x", 1, [ck("x", 2024, 0)], { 2023: "m" }), 2026)).toEqual([2026, 2024, 2023]);
  });
});

describe("今月・持ち越し", () => {
  const march = item("march", 3, [ck("march", 2026, 0)]);
  const marchDone = item("done", 3, [ck("done", 2026, 0, "2026-03-02")]);
  const june = item("june", 6, [ck("june", 2026, 0)]);
  const empty = item("empty", 6, []);
  const items = [june, march, marchDone, empty];

  it("今月の項目は、月が今月で今年のチェックがあるもの", () => {
    expect(thisMonthItems(items, 6, 2026).map((i) => i.id)).toEqual(["june"]);
  });
  it("持ち越しは、前の月でまだそろっていないものだけ", () => {
    expect(carriedOver(items, 6, 2026).map((i) => i.id)).toEqual(["march"]);
  });
  it("チェックの無い項目は持ち越しにならない", () => {
    expect(carriedOver([item("e", 1, [])], 6, 2026)).toEqual([]);
  });
  it("全体の進み", () => {
    expect(totalProgress(items, 2026)).toEqual({ done: 1, total: 3 });
  });
  it("月→名前の順に並べる", () => {
    expect(sortItems(items).map((i) => i.id)).toEqual(["done", "march", "empty", "june"]);
  });
});

describe("文字の整え", () => {
  it("前後の空白を取り、空なら null、長ければ切る", () => {
    expect(cleanText("  窓  ", 10)).toBe("窓");
    expect(cleanText("   ", 10)).toBeNull();
    expect(cleanText("あいうえお", 3)).toBe("あいう");
  });
  it("日付を月日にする", () => {
    expect(formatDay("2026-03-04")).toBe("3月4日");
  });
});
