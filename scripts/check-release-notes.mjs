// ユーザー向けの変更なのに更新履歴(src/data/releases.ts)が更新されない、
// あるいは version がずれる、のを防ぐためのCIチェック(警告ではなく失敗させる)。
//
// 例外(更新履歴に載せない変更。依存更新・内部リファクタ・docsのみ等):
//   - PRに `no-release-note` ラベルを付ける
//   - PRのタイトル/本文、またはコミットメッセージに `[skip release-note]` を含める
// 例外にしても、versionの一致(releases.ts / package.json / package-lock.json)は常に確認する。
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

export const SKIP_LABEL = "no-release-note";
export const SKIP_MARKER = "[skip release-note]";
const RELEASES_PATH = "src/data/releases.ts";

// ユーザーに見える挙動・文言・選択肢に影響しうるディレクトリ。
// 共通パッケージ(packages/core/src/)は各アプリの画面に影響するため、リポジトリルートからの相対パスで監視する(#200)。
// ただし core の変更は、**そのアプリから届くモジュールのときだけ**そのアプリのユーザー向けの変更として扱う(#359。
// 以前は、どのアプリの検査でも core の変更を対象にし、core を1行変えると全アプリで更新履歴と版上げが要った)。
// 届くかどうかは coreModulesReachableFrom で調べる。調べられないとき(null)は、安全側として core の変更をすべて対象にする。
export const CORE_PREFIX = "packages/core/src/";
const WATCHED_PREFIXES = ["src/app/", "src/components/", "src/lib/", "src/constants/", "public/", CORE_PREFIX];

/**
 * @param {string} file 変更されたファイル(アプリ相対。core はリポジトリルートからの相対)
 * @param {Set<string> | null} [coreReachable] このアプリから届く core のファイル(coreModulesReachableFrom の結果)。
 *   省略または null のときは、絞らずに、すべての core の変更を対象にする。
 */
export function isUserFacingChange(file, coreReachable = null) {
  if (!WATCHED_PREFIXES.some((p) => file.startsWith(p))) return false;
  if (/\.test\.tsx?$/.test(file)) return false;
  if (file === "src/lib/db/database.types.ts") return false;
  if (file.startsWith(CORE_PREFIX) && coreReachable && !coreReachable.has(file)) return false;
  return true;
}

// --- そのアプリから届く core のモジュール(#359) ---
// アプリのソースが `@note/core/...` で import する core のファイルを集め、core の中の相対 import(`./` `../`)を辿って閉包を作る。
// 正規表現で読む(新しい依存パッケージは使わない)。文字列として `@note/core/<パス>` が出てくれば、コメントでも拾う(多めに拾う分には安全側)。

const CORE_SPECIFIER = /@note\/core\/([A-Za-z0-9_\-./]*[A-Za-z0-9_-])/g;
const DYNAMIC_CORE_SPECIFIER = /@note\/core\/(?:\$\{|["'`]\s*\+)/;
const RELATIVE_SPECIFIER = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']*)["']/g;
const SOURCE_EXT = /\.(?:tsx?|mts|mjs|jsx?|css)$/;
// アプリの中で、本番の画面に入らないもの(依存の置き場・生成物・テスト・ドキュメント)。
const SKIP_DIRS = new Set(["node_modules", ".next", "coverage", "playwright-report", "test-results", "docs", "e2e", "e2e-supabase"]);
const SKIP_FILE = /(?:\.test\.|\.spec\.|^vitest\.|^playwright[\w.-]*\.config\.)/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(name)) yield* walk(path);
    } else if (SOURCE_EXT.test(name) && !SKIP_FILE.test(name)) {
      yield path;
    }
  }
}

// `@note/core/<rest>` が指す core のファイル(packages/core/package.json の exports と同じ対応)。見つからなければ null。
function resolveCoreSpecifier(root, rest) {
  const src = join(root, CORE_PREFIX);
  // 層(platform / family / childRecord)の下の components/ と auth は .tsx、それ以外は .ts(exports の対応と同じ)。
  const candidates = /^(?:platform|family|childRecord)\/(?:components\/|auth$)/.test(rest) ? [`${rest}.tsx`] : [`${rest}.ts`, `${rest}.tsx`, `${rest}/index.ts`];
  const hit = candidates.find((c) => existsSync(join(src, c)) && statSync(join(src, c)).isFile());
  return hit ? CORE_PREFIX + hit : null;
}

// core の中の相対 import が指すファイル。見つからなければ null。
function resolveRelative(root, fromFile, specifier) {
  const target = posix.normalize(posix.join(posix.dirname(fromFile), specifier));
  // .json はデータ(japanMap.json など)。import 先として解決する(辿った先に含まれるので、変更はそのアプリの変更として数える)。
  const candidates = SOURCE_EXT.test(target) || /\.json$/.test(target) ? [target] : [`${target}.ts`, `${target}.tsx`, `${target}/index.ts`, `${target}/index.tsx`];
  return candidates.find((c) => existsSync(join(root, c)) && statSync(join(root, c)).isFile()) ?? null;
}

/**
 * アプリから届く core のファイル(リポジトリルートからの相対パス)の集合を返す。
 * 絞れないとき(動的な `@note/core/${…}` の import がある・import を解決できない)は null。呼び出し側は、すべての core を対象にする。
 * @param {string} root リポジトリのルート
 * @param {string} appDir ルートからのアプリのディレクトリ(例 apps/kaden)
 * @returns {Set<string> | null}
 */
export function coreModulesReachableFrom(root, appDir) {
  const reached = new Set();
  const queue = [];
  const enqueue = (file) => {
    if (!reached.has(file)) {
      reached.add(file);
      queue.push(file);
    }
  };

  const scan = (text) => {
    if (DYNAMIC_CORE_SPECIFIER.test(text)) return false;
    for (const [, rest] of text.matchAll(CORE_SPECIFIER)) {
      // 文章中の「@note/core/...」のような、パスではない言及は無視する(読み取れた先頭の部分だけで判断する)。
      if (/^\.+$/.test(rest)) continue;
      const file = resolveCoreSpecifier(root, rest);
      if (!file) return false;
      enqueue(file);
    }
    return true;
  };

  for (const file of walk(join(root, appDir))) {
    if (!scan(readFileSync(file, "utf8"))) return null;
  }
  while (queue.length > 0) {
    const file = queue.pop();
    const text = readFileSync(join(root, file), "utf8");
    if (!scan(text)) return null;
    for (const [, specifier] of text.matchAll(RELATIVE_SPECIFIER)) {
      const next = resolveRelative(root, file, specifier);
      if (!next) return null;
      enqueue(next);
    }
  }
  return reached;
}

// 先頭(releases[0])のversion。releases.tsは新しい順に並べる決まり。
export function topReleaseVersion(source) {
  const m = source.match(/version:\s*"(\d+\.\d+\.\d+)"/);
  return m ? m[1] : null;
}

export function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * @param {object} input
 * @param {string[]} input.changedFiles BASE..HEADで変わったファイル
 * @param {string[]} input.labels PRのラベル名
 * @param {string} input.skipText PRタイトル・本文・コミットメッセージを連結したもの
 * @param {string} input.releasesSource HEADのreleases.ts
 * @param {string | null} input.baseReleasesSource BASEのreleases.ts(無ければnull)
 * @param {string} input.packageVersion package.jsonのversion
 * @param {string} input.lockVersion package-lock.jsonのトップレベルversion
 * @param {Set<string> | null} [input.coreReachable] このアプリから届く core のファイル。省略・null なら、すべての core の変更が対象(#359)
 * @returns {{ ok: boolean, errors: string[], notes: string[] }}
 */
export function checkReleaseNotes(input) {
  const errors = [];
  const notes = [];

  // 1. versionの一致は、例外指定に関係なく常に確認する。
  const top = topReleaseVersion(input.releasesSource);
  if (!top) {
    errors.push(`${RELEASES_PATH} から先頭のversionを読み取れませんでした。`);
  } else {
    if (top !== input.packageVersion) {
      errors.push(`${RELEASES_PATH} の先頭version(${top})と package.json のversion(${input.packageVersion})が一致しません。`);
    }
    if (input.lockVersion !== input.packageVersion) {
      errors.push(`package-lock.json のversion(${input.lockVersion})と package.json のversion(${input.packageVersion})が一致しません。`);
    }
  }

  // 2. ユーザー向けの変更があるときは、更新履歴の追加を必須にする。
  const userFacing = input.changedFiles.filter((file) => isUserFacingChange(file, input.coreReachable));
  if (userFacing.length === 0) {
    notes.push("ユーザー向けの変更が無いため、更新履歴の追加チェックはスキップしました。");
    return { ok: errors.length === 0, errors, notes };
  }

  const skipped = input.labels.includes(SKIP_LABEL) || input.skipText.toLowerCase().includes(SKIP_MARKER);
  if (skipped) {
    notes.push(`例外指定(ラベル ${SKIP_LABEL} または ${SKIP_MARKER})のため、更新履歴の追加チェックはスキップしました。`);
    return { ok: errors.length === 0, errors, notes };
  }

  if (!input.changedFiles.includes(RELEASES_PATH)) {
    errors.push(
      `ユーザー向けの変更があるのに ${RELEASES_PATH} が更新されていません(対象: ${userFacing.slice(0, 5).join(", ")}${userFacing.length > 5 ? " ほか" : ""})。` +
        `更新履歴を追加してversionを上げてください。更新履歴に載せない変更なら、PRに ${SKIP_LABEL} ラベルを付けるか、PR本文かコミットメッセージに ${SKIP_MARKER} と書いてください。`
    );
  } else if (top && input.baseReleasesSource) {
    const baseTop = topReleaseVersion(input.baseReleasesSource);
    if (baseTop && compareVersions(top, baseTop) <= 0) {
      errors.push(`${RELEASES_PATH} の先頭version(${top})が変更前(${baseTop})より新しくありません。新しいversionを先頭に追加してください。`);
    }
  }

  if (errors.length === 0) notes.push("更新履歴とversionの更新を確認しました。");
  return { ok: errors.length === 0, errors, notes };
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

// モノレポでは package-lock.json がリポジトリルートに1つだけあり、このアプリの version は
// `packages["apps/<app>"]` に入る。ルート直下の version(= ルートの package.json)ではない。
function readLockVersion() {
  const topLevel = git("rev-parse", "--show-toplevel").trim();
  const prefix = git("rev-parse", "--show-prefix").trim().replace(/\/$/, "");
  const lock = JSON.parse(readFileSync(`${topLevel}/package-lock.json`, "utf8"));
  return lock.packages?.[prefix]?.version ?? lock.version;
}

// このアプリから届く core のファイル(#359)。絞れなければ null(=すべての core の変更を対象にする)。
function readCoreReachable() {
  const topLevel = git("rev-parse", "--show-toplevel").trim();
  const prefix = git("rev-parse", "--show-prefix").trim().replace(/\/$/, "");
  const reachable = coreModulesReachableFrom(topLevel, prefix);
  if (!reachable) console.log("このアプリから届く core のモジュールを絞れなかったため、core の変更はすべて対象にします。");
  return reachable;
}

function main() {
  const base = process.env.BASE ?? "";
  if (!base || /^0+$/.test(base)) {
    console.log("比較対象のベースコミットが無いため、このチェックをスキップします。");
    return 0;
  }

  const labels = JSON.parse(process.env.PR_LABELS || "[]");
  const skipText = [process.env.PR_TITLE, process.env.PR_BODY, git("log", "--format=%B", `${base}..HEAD`)].join("\n");
  let baseReleasesSource = null;
  try {
    // `./` は現在のディレクトリ(アプリのルート)からの相対パスを意味する。
    baseReleasesSource = git("show", `${base}:./${RELEASES_PATH}`);
  } catch {
    // BASEにreleases.tsが無い場合は、versionの増加チェックだけ行わない。
  }

  const result = checkReleaseNotes({
    // --relative: アプリのルートからの相対パスで返す(他のアプリの変更は含めない)。
    // core の変更はアプリ配下ではないため、ルート基準(:/)で別に取って足す(--relative はアプリ外を返さない)。
    changedFiles: [
      ...git("diff", "--name-only", "--relative", base, "HEAD").split("\n"),
      ...git("diff", "--name-only", base, "HEAD", "--", `:/${CORE_PREFIX}`).split("\n"),
    ].filter(Boolean),
    labels,
    skipText,
    releasesSource: readFileSync(RELEASES_PATH, "utf8"),
    baseReleasesSource,
    packageVersion: JSON.parse(readFileSync("package.json", "utf8")).version,
    lockVersion: readLockVersion(),
    coreReachable: readCoreReachable(),
  });

  for (const n of result.notes) console.log(n);
  for (const e of result.errors) console.log(`::error::${e}`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
