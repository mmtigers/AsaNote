import { describe, expect, it } from "vitest";
import { contrastRatio, findContrastFailures, parseThemeTokens, resolveToken } from "./themeContrast";

const CSS = `
@import "tailwindcss";
/* :root { --ink: #ffffff; } はコメントなので読まない */
:root {
  --bg: #ffffff;
  --fg: #767676;
  --weak: #999;
  --alias: var(--fg);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #000000;
    --fg: #8a8a8a;
  }
}

.other { color: var(--fg); }
`;

describe("contrastRatio", () => {
  it("黒と白は 21:1、同じ色は 1:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#abcdef", "#abcdef")).toBeCloseTo(1, 5);
  });

  it("WCAG の例どおり、#767676 は白の上で 4.54:1(順番を入れ替えても同じ)", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#ffffff", "#767676")).toBeCloseTo(4.54, 2);
  });

  it("3桁の色も読める", () => {
    expect(contrastRatio("#fff", "#ffffff")).toBeCloseTo(1, 5);
  });

  it("色でない値は失敗にする", () => {
    expect(() => contrastRatio("red", "#ffffff")).toThrow();
  });
});

describe("parseThemeTokens", () => {
  it("明るい表示と、それを引き継いだ暗い表示を読む(コメントの中は読まない)", () => {
    const { light, dark } = parseThemeTokens(CSS);
    expect(light["--bg"]).toBe("#ffffff");
    expect(light["--ink"]).toBeUndefined();
    expect(dark?.["--bg"]).toBe("#000000");
    expect(dark?.["--weak"]).toBe("#999");
  });

  it("暗い表示の指定が無ければ dark は null", () => {
    expect(parseThemeTokens(":root { --bg: #fff; }").dark).toBeNull();
  });

  it("var() をたどって色を返す", () => {
    const { light } = parseThemeTokens(CSS);
    expect(resolveToken(light, "--alias")).toBe("#767676");
    expect(() => resolveToken(light, "--none")).toThrow();
  });
});

describe("findContrastFailures", () => {
  it("4.5:1 以上の組は合格", () => {
    expect(findContrastFailures(CSS, [["--alias", "--bg"]])).toEqual([]);
  });

  it("4.5:1 を下回る組と、トークンが無い組を、明暗ごとに返す", () => {
    // #999 は白の上で 2.85:1(不合格)、黒の上では 7.37:1(合格)。
    expect(findContrastFailures(CSS, [["--weak", "--bg"], ["--missing", "--bg"]])).toEqual([
      { mode: "light", foreground: "--weak", background: "--bg", ratio: 2.85 },
      { mode: "light", foreground: "--missing", background: "--bg", ratio: 0 },
      { mode: "dark", foreground: "--missing", background: "--bg", ratio: 0 },
    ]);
  });

  it("基準の値を変えられる", () => {
    expect(findContrastFailures(CSS, [["--weak", "--bg"]], 2.5)).toEqual([]);
  });
});
