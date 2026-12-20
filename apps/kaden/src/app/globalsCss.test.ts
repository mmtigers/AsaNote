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

// このアプリだけが使う文字と背景の組。勤務のタグ・状態の札・「よかった」のチップの文字 --calm-text・--hot-text(#520・#593)
const APP_CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...["--calm-soft", "--surface"].map((bg) => ["--calm-text", bg] as const),
  ...["--hot-soft", "--surface"].map((bg) => ["--hot-text", bg] as const),
  // 手放した(.tag の既定)・そろそろ(.t-futsu)の札
  ["--sub", "--surface-2"],
  ["--accent-text", "--accent-soft"],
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

  // 家電の状態・お手入れの札(使用中・すっきり・お手入れどき・故障中・そろそろ・手放した)は 12px 以上で、
  // 文字の色は、塗りの --calm・--hot ではなく、4.5:1 を確かめた文字用のトークンを使う(#593)。
  it("状態の札は 12px 以上で、文字は文字用のトークン(--calm-text・--hot-text・--accent-text・--sub)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    const rule = (selector: string) => [...css.matchAll(new RegExp(`(?:^|[}\\s])\\${selector}\\{([^}]*)\\}`, "g"))].map((m) => m[1]!);
    const tag = rule(".tag").join(";");
    expect(Number(/font-size:(\d+)px/.exec(tag)?.[1])).toBeGreaterThanOrEqual(12);
    expect(tag).toContain("color:var(--sub)");
    for (const [selector, color] of [
      [".t-kaikin", "--calm-text"],
      [".t-zangyo", "--hot-text"],
      [".t-nyuin", "--hot-text"],
      [".t-futsu", "--accent-text"],
    ] as const) {
      const bodies = rule(selector);
      expect(bodies.length, selector).toBeGreaterThan(0);
      for (const body of bodies) expect(body, selector).toContain(`color:var(${color})`);
    }
  });

  // 入力欄の文字は 16px 以上(iOS の自動拡大を防ぐ。#650)。クラス指定で 16px 未満に戻らないことも固定する。
  it("入力欄・セレクト・テキストエリアの文字が 16px 以上で、主要ボタンが 44px 以上", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain("font-size: max(16px, 1em);");
    // font:inherit は @layer base の下限を上書きするので、入力欄には使わない。
    expect(css).not.toMatch(/(?:input|textarea|select)[^{]*\{[^}]*font:inherit/);
    expect(css).not.toContain("font-size:12px;padding:8px");
    for (const selector of [".btn\\.small", ".chip", ".pillbtn"]) {
      const body = new RegExp(`${selector}\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      expect(Number(/min-height:(\d+)px/.exec(body)?.[1]), selector).toBeGreaterThanOrEqual(44);
    }
    const onb = /\.onb select\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(onb).not.toMatch(/font-size:(?:1[0-5]|[0-9])px/);
  });

  it("キーボードのフォーカスの見え方を、core の共通スタイルから読み込んでいる(#536)", () => {
    const css = readFileSync(GLOBALS_CSS, "utf8");
    expect(css).toContain('@import "../../../../packages/core/src/platform/focus.css";');
  });
});
