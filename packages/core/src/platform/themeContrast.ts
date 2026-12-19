// 各アプリの globals.css の色のトークン(CSS 変数)を読み、文字と背景の組のコントラスト比を確かめる(WCAG 2.x の式)。
// 各アプリの globalsCss.test.ts から使い、値を変えたときに基準(4.5:1)を下回る後戻りを防ぐ(#518・#519・#520・#522)。
//
// 読むのは、ファイルの最上位の最初の `:root { ... }`(明るい表示)と、
// `@media (prefers-color-scheme: dark) { :root { ... } }`(暗い表示。明るい表示の値を引き継いで上書きする)だけ。
// 値は `#rgb` / `#rrggbb` と、ほかのトークンを指す `var(--x)` に対応する。

export type ThemeMode = "light" | "dark";
export type ThemeTokens = Record<string, string>;

/** 普通の大きさの文字に求めるコントラスト比(WCAG 2.x の AA)。 */
export const MIN_TEXT_CONTRAST = 4.5;

function parseDeclarations(body: string): ThemeTokens {
  const tokens: ThemeTokens = {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    if (name !== undefined && value !== undefined) tokens[name] = value.trim();
  }
  return tokens;
}

/** `{` の位置から、対応する `}` までの中身を返す。 */
function blockBody(css: string, openBrace: number): string {
  let depth = 0;
  for (let i = openBrace; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(openBrace + 1, i);
    }
  }
  throw new Error("globals.css の括弧が閉じていません");
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** globals.css から、明るい表示と暗い表示のトークンを読む。暗い表示の指定が無いアプリは、dark が null。 */
export function parseThemeTokens(cssText: string): { light: ThemeTokens; dark: ThemeTokens | null } {
  const css = stripComments(cssText);
  const rootMatch = /(^|\n):root\s*\{/.exec(css);
  if (!rootMatch) throw new Error("globals.css に :root の指定がありません");
  const light = parseDeclarations(blockBody(css, rootMatch.index + rootMatch[0].length - 1));

  const mediaMatch = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/.exec(css);
  if (!mediaMatch) return { light, dark: null };
  const media = blockBody(css, mediaMatch.index + mediaMatch[0].length - 1);
  const darkRoot = /:root[^{]*\{/.exec(media);
  if (!darkRoot) return { light, dark: null };
  const dark = { ...light, ...parseDeclarations(blockBody(media, darkRoot.index + darkRoot[0].length - 1)) };
  return { light, dark };
}

/** `var(--x)` をたどって、色の値を返す。 */
export function resolveToken(tokens: ThemeTokens, name: string): string {
  let value = tokens[name];
  const seen = new Set<string>();
  while (value !== undefined) {
    const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value)?.[1];
    if (ref === undefined) return value;
    if (seen.has(ref)) throw new Error(`${name} の参照が循環しています`);
    seen.add(ref);
    value = tokens[ref];
  }
  throw new Error(`${name} が定義されていません`);
}

function parseHex(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (hex === undefined) throw new Error(`色 ${color} は #rgb か #rrggbb で書いてください`);
  const digits = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const channel = (i: number) => parseInt(digits.slice(i, i + 2), 16);
  return [channel(0), channel(2), channel(4)];
}

/** WCAG 2.x の相対輝度。 */
export function relativeLuminance(color: string): number {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = parseHex(color);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** 2色のコントラスト比(1〜21)。 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** [文字(前景)のトークン, 背景のトークン] */
export type ContrastPair = readonly [foreground: string, background: string];

const SURFACES = ["--bg", "--surface", "--surface-2"] as const;

/**
 * 全アプリに共通する、文字と背景の組。
 * - 本文 `--ink`・補足 `--sub` は、画面の背景・カード・薄い区画の上で読める(#520)
 * - 文字用のアクセント色 `--accent-text` は、それらと選択中の薄いアクセント色の上で読める(#518)
 * - 主ボタンは `--accent-strong` の上に `--accent-ink`(#519)
 * - 危険・エラーは `--danger`(文字・枠)・`--danger-soft`(帯の背景)・`--danger-ink`(危険ボタンの文字)(#522)
 */
export const COMMON_CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...SURFACES.map((bg) => ["--ink", bg] as const),
  ...SURFACES.map((bg) => ["--sub", bg] as const),
  ...[...SURFACES, "--accent-soft"].map((bg) => ["--accent-text", bg] as const),
  ["--accent-ink", "--accent-strong"],
  ...[...SURFACES, "--danger-soft"].map((bg) => ["--danger", bg] as const),
  ["--danger-ink", "--danger"],
];

export type ContrastFailure = { mode: ThemeMode; foreground: string; background: string; ratio: number };

/** 組のうち、基準を下回るもの(と、トークンが無いもの)を返す。空なら合格。 */
export function findContrastFailures(
  cssText: string,
  pairs: readonly ContrastPair[] = COMMON_CONTRAST_PAIRS,
  minRatio: number = MIN_TEXT_CONTRAST,
): ContrastFailure[] {
  const { light, dark } = parseThemeTokens(cssText);
  const failures: ContrastFailure[] = [];
  const modes: [ThemeMode, ThemeTokens][] = dark ? [["light", light], ["dark", dark]] : [["light", light]];
  for (const [mode, tokens] of modes) {
    for (const [foreground, background] of pairs) {
      let ratio: number;
      try {
        ratio = contrastRatio(resolveToken(tokens, foreground), resolveToken(tokens, background));
      } catch {
        ratio = 0;
      }
      if (ratio < minRatio) failures.push({ mode, foreground, background, ratio: Math.round(ratio * 100) / 100 });
    }
  }
  return failures;
}
