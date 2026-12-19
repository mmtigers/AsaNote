import { describe, expect, it } from "vitest";
import { emptyFilterMessage } from "./emptyFilter";

// #542: 絞り込みで0件のとき、記録が無いのではなく条件に合うものが無いと分かる文にする。
describe("emptyFilterMessage", () => {
  it("種類で絞り込んで0件なら、その種類の記録がまだ無いと書く", () => {
    expect(emptyFilterMessage("wine", null)).toBe("ワインの記録はまだありません。");
  });
  it("日付を選んで0件なら、その日の記録が無いと書く(種類も選んでいればその種類)", () => {
    expect(emptyFilterMessage("all", "2026-12-05")).toBe("12月5日の記録はありません。");
    expect(emptyFilterMessage("beer", "2026-12-05")).toBe("12月5日のビールの記録はありません。");
  });
  it("絞り込みが無ければ、まだ記録が無いと書く", () => {
    expect(emptyFilterMessage("all", null)).toBe("まだ記録がありません。");
  });
});
