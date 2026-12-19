import { describe, expect, it } from "vitest";
import { setPrefillDrink, takePrefillDrink } from "./prefill";

describe("prefill", () => {
  it("渡したお酒は一度だけ取り出せる", () => {
    expect(takePrefillDrink()).toBeNull();
    setPrefillDrink("d1");
    expect(takePrefillDrink()).toBe("d1");
    expect(takePrefillDrink()).toBeNull();
  });
});

describe("prefill(飲みたいから)", () => {
  it("渡したお酒の名前・種類・産地は、一度だけ取り出せる", async () => {
    const { setPrefillFamous, takePrefillFamous } = await import("./prefill");
    expect(takePrefillFamous()).toBeNull();
    const value = { kind: "wine" as const, name: "丘の赤", origin: { country: "250", pref: null, region: "ボルドー" }, wineColor: "red" as const };
    setPrefillFamous(value);
    expect(takePrefillFamous()).toEqual(value);
    expect(takePrefillFamous()).toBeNull();
  });
});
