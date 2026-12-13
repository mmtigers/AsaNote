import { readdirSync } from "node:fs";
import { join } from "node:path";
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

  it("apps/ の下のアプリは、すべて一覧にある(足し忘れの防止)", () => {
    const dirs = readdirSync(join(process.cwd(), "..", "..", "apps"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(dirs.length).toBeGreaterThan(0);
    const ids = new Set<string>(noteApps.map((a) => a.id));
    expect(dirs.filter((d) => !ids.has(d))).toEqual([]);
  });
});
