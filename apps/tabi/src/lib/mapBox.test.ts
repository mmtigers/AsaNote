import { JAPAN_MAP, PREF_IDS, prefBoxes } from "@note/core/map/japan";
import { describe, expect, it } from "vitest";
import { mapBox } from "./mapBox";

describe("mapBox", () => {
  it("全国は、47県がすべて収まる四角で、日本が中央に来る(全体の四角より小さい)", () => {
    const [x, y, w, h] = mapBox(null);
    const boxes = prefBoxes();
    for (const id of PREF_IDS) {
      const b = boxes[id]!;
      expect(b[0]).toBeGreaterThanOrEqual(x);
      expect(b[2]).toBeLessThanOrEqual(x + w);
      expect(b[1]).toBeGreaterThanOrEqual(y);
      expect(b[3]).toBeLessThanOrEqual(y + h);
    }
    expect(w).toBeLessThan(JAPAN_MAP.w);
  });
  it("地方は共通の表示範囲", () => {
    expect(mapBox(2)).toHaveLength(4);
  });
});
