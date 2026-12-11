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
