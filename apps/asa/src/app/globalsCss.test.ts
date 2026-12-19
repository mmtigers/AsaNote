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

// このアプリだけが使う文字と背景の組。結果のバッジの文字 --amber-text・--calm-text(#520)
const APP_CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...["--amber-soft", "--surface", "--bg"].map((bg) => ["--amber-text", bg] as const),
  ...["--calm-soft", "--surface", "--bg"].map((bg) => ["--calm-text", bg] as const),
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

  // ピンチ拡大を許可する(#521)。拡大を止める指定が戻らないようにし、入力欄をタップしたときの自動の拡大を防ぐ指定を固定する。
  it("viewport でピンチ拡大を止めず、入力欄の文字を 16px 以上にしている", () => {
    const layout = readFileSync(fileURLToPath(new URL("./layout.tsx", import.meta.url)), "utf8");
    expect(layout).not.toMatch(/^\s*(userScalable|maximumScale):/m);
    expect(readFileSync(GLOBALS_CSS, "utf8")).toContain("font-size: max(16px, 1em);");
  });

  it("キーボードのフォーカスの見え方を、core の共通スタイルから読み込んでいる(#536)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain('@import "../../../../packages/core/src/platform/focus.css";');
  });
});
