import { describe, expect, it } from "vitest";
import { noteApps } from "./noteApps";

describe("noteApps", () => {
  it("id が重複しない", () => {
    expect(new Set(noteApps.map((a) => a.id)).size).toBe(noteApps.length);
  });

  it("url があるものは https の本番URL(末尾スラッシュなし)", () => {
    for (const a of noteApps) {
      if (a.url !== null) expect(a.url).toMatch(/^https:\/\/[^/]+$/);
    }
  });
});
