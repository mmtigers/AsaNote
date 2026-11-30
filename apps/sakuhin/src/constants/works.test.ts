import { describe, expect, it } from "vitest";
import { DEFAULT_FRAME, FRAMES, frameLabel, kindLabel, normalizeFrame } from "./works";

describe("額縁と種類", () => {
  it("額縁は銅・銀・金の3種類で、初期値は銅", () => {
    expect(FRAMES.map((f) => f.label)).toEqual(["銅", "銀", "金"]);
    expect(DEFAULT_FRAME).toBe("copper");
    expect(frameLabel("silver")).toBe("銀");
  });

  it("昔の額縁の値は、見た目の近い銅・銀・金に読み替える", () => {
    expect(normalizeFrame("wood")).toBe("copper");
    expect(normalizeFrame("auto")).toBe("copper");
    expect(normalizeFrame("white")).toBe("silver");
    expect(normalizeFrame("black")).toBe("silver");
    expect(normalizeFrame("color")).toBe("gold");
    expect(normalizeFrame("gold")).toBe("gold");
    expect(normalizeFrame("silver")).toBe("silver");
  });

  it("種類の表示名", () => {
    expect(kindLabel("calligraphy")).toBe("書写・文字");
  });
});
