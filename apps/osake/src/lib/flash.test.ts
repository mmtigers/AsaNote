import { describe, expect, it } from "vitest";
import { setFlash, takeFlash } from "./flash";

describe("flash", () => {
  it("渡した知らせは、一度だけ取り出せる", () => {
    expect(takeFlash()).toBeNull();
    setFlash("記録しました", "wine");
    expect(takeFlash()).toEqual({ message: "記録しました", kind: "wine" });
    expect(takeFlash()).toBeNull();
  });

  it("種類を渡さなければ null", () => {
    setFlash("記録しました");
    expect(takeFlash()).toEqual({ message: "記録しました", kind: null });
  });
});
