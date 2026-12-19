// @vitest-environment node
//
// import.meta.url を使ってファイルを読むため、jsdom ではなく node 環境で動かす。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COMMON_CONTRAST_PAIRS, findContrastFailures, type ContrastPair } from "@note/core/platform/themeContrast";
import { describe, expect, it } from "vitest";

// Tailwind は、アプリのディレクトリの外にある共通コード(packages/core)を自動では走査しない。
// この指定が外れると、core へ移した部品のスタイルが本番だけ静かに欠ける(ビルドも型検査も通る)ため、固定する。
const GLOBALS_CSS = fileURLToPath(new URL("./globals.css", import.meta.url));

// このアプリだけが使う文字と背景の組。手書きノート(紙・入力欄・ふきだし・写真の台紙)と、図鑑の金のカード(#539 で暗い表示にも対応)。
const APP_CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...["--paper", "--field", "--field-focus", "--chip", "--say-left", "--say-right", "--photo"].map((bg) => ["--notebook-ink", bg] as const),
  ["--notebook-sub", "--paper"],
  ["--pen", "--paper"],
  ["--paper", "--notebook-ink"],
  ...["--gold-1", "--gold-2"].map((bg) => ["--ink", bg] as const),
];

describe("globals.css", () => {
  it("@note/core の部品のクラスを Tailwind が拾うよう、packages/core/src を @source に指定している", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain('@source "../../../../packages/core/src";');
  });

  it("core のテストファイルは走査しない(テスト内の文字から、余計なクラスが作られないように)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain('@source not "../../../../packages/core/src/**/*.test.{ts,tsx}";');
  });

  // 色の値を変えたときに、文字が読めなくなる後戻りを防ぐ(#518 文字用のアクセント色・#519 主ボタン・#520 補足の文字・#522 危険色)。
  it("文字と背景のトークンの組が、明るい表示・暗い表示とも 4.5:1 以上", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(findContrastFailures(css, [...COMMON_CONTRAST_PAIRS, ...APP_CONTRAST_PAIRS])).toEqual([]);
  });

  it("キーボードのフォーカスの見え方を、core の共通スタイルから読み込んでいる(#536)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain('@import "../../../../packages/core/src/platform/focus.css";');
  });

  it("端末がダークモードのときの配色がある(#539)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain("color-scheme: dark;");
  });
});
