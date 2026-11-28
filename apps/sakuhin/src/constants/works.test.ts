import { describe, expect, it } from "vitest";
import { autoFrame, kindLabel, resolveFrame } from "./works";

describe("額縁と種類", () => {
  it("自動の額縁は、書写・文字だけ黒、ほかは木", () => {
    expect(autoFrame("calligraphy")).toBe("black");
    expect(autoFrame("drawing")).toBe("wood");
    expect(autoFrame("craft")).toBe("wood");
    expect(resolveFrame("auto", "calligraphy")).toBe("black");
    expect(resolveFrame("gold", "calligraphy")).toBe("gold");
  });

  it("種類の表示名", () => {
    expect(kindLabel("calligraphy")).toBe("書写・文字");
  });
});
