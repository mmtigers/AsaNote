import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { noteApps, notesDeletedWithAccount, otherSharedNoteTitles, sharedAccountApps } from "./noteApps";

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

describe("同じアカウントで使えるノートの名前(#534・#513)", () => {
  it("おやノート(別のログイン)は含めない", () => {
    expect(sharedAccountApps().map((a) => a.id)).not.toContain("oya");
    expect(sharedAccountApps()).toHaveLength(noteApps.length - 1);
  });

  it("ほかのノートは、いま開いているノートを除いて noteApps の順に並ぶ", () => {
    const names = otherSharedNoteTitles("eiga");
    expect(names).not.toContain("えいがノート");
    expect(names).not.toContain("おやノート");
    expect(names).toEqual(noteApps.filter((a) => a.id !== "eiga" && a.id !== "oya").map((a) => a.title));
  });

  it("short では「ノート」を外す(旧名の「さくひん」は出ない)", () => {
    const names = otherSharedNoteTitles("yume", { short: true });
    expect(names.slice(0, 3)).toEqual(["あさ", "よる", "かざる"]);
    expect(names.join("・")).not.toMatch(/さくひん|ノート/);
  });

  it("退会で消えるノートは、いま開いているノートが先頭で、おやノート以外のすべて", () => {
    const names = notesDeletedWithAccount("tabi");
    expect(names[0]).toBe("たびノート");
    expect(new Set(names)).toEqual(new Set(sharedAccountApps().map((a) => a.title)));
  });
});
