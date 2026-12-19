// @vitest-environment node
//
// import.meta.url を使ってファイルを読むため、jsdom ではなく node 環境で動かす。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const FOCUS_CSS = readFileSync(fileURLToPath(new URL("./focus.css", import.meta.url)), "utf8");

describe("focus.css(全アプリ共通のフォーカスの見え方。#536)", () => {
  it(":focus-visible だけに、文字用のアクセント色の枠を、すき間をあけて付ける", () => {
    expect(FOCUS_CSS).toMatch(/:focus-visible\s*\{\s*outline: 2px solid var\(--accent-text, var\(--ink\)\);\s*outline-offset: 2px;/);
    expect(FOCUS_CSS).not.toMatch(/:focus\s*\{/);
  });

  it("部品のユーティリティで上書きできるよう、base の層に置く", () => {
    expect(FOCUS_CSS).toContain("@layer base {");
  });
});
