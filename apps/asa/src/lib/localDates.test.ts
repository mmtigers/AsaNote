// @vitest-environment node
//
// 日付文字列を UTC で切り出していないかの検査(#488。方針は docs/MONOREPO.md「日付と『今日』の基準」)。
// `new Date().toISOString().slice(0, 10)` は UTC の日付なので、日本時間の 0〜9 時は前日になる
// (書き出しのファイル名・ゴミ箱の「削除した日」で起きていた)。端末のローカルの日付は
// `@note/core/platform/date` の `toDateInputValue` で作る。
//
// 対象は全アプリの src と packages/core/src(テストを除く)。次は意図して日本時間に固定しているので外す:
// - apps/oya(おやノートは JST 固定。apps/oya/src/lib/jst.ts)
// - 下の JST_FIXED(時差を足してから UTC として切り出す、日本時間の計算)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

const EXCLUDED_APPS = new Set(["oya"]);
const JST_FIXED = new Set([
  // 連絡メモ(あさノート・よるノート)。Edge Function と同じく日本時間の日付で扱う。
  "packages/core/src/childRecord/liaisonMemo.ts",
]);

const UTC_DATE = [
  /toISOString\(\)\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)/,
  /toISOString\(\)\s*\.\s*split\(\s*["'`]T["'`]\s*\)/,
];

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== "node_modules") yield* sources(path);
    } else if (/\.(?:tsx?|mjs|js)$/.test(name) && !/\.(?:test|spec)\.[^.]+$/.test(name)) {
      yield path;
    }
  }
}

const roots = [
  ...readdirSync(join(ROOT, "apps"))
    .filter((a) => !EXCLUDED_APPS.has(a) && existsSync(join(ROOT, "apps", a, "src")))
    .map((a) => join(ROOT, "apps", a, "src")),
  join(ROOT, "packages/core/src"),
];

describe("日付文字列はローカルの日付で作る(#488)", () => {
  it("調べる場所が見つかる(このテストが空振りしない)", () => {
    expect(roots.length).toBeGreaterThanOrEqual(10);
    expect([...sources(join(ROOT, "apps/asa/src"))].length).toBeGreaterThan(10);
  });

  it("アプリと core のソースで toISOString() の先頭 10 文字(UTC の日付)を日付として使っていない", () => {
    const hits: string[] = [];
    for (const root of roots) {
      for (const file of sources(root)) {
        const rel = relative(ROOT, file).split("\\").join("/");
        if (JST_FIXED.has(rel)) continue;
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (UTC_DATE.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(hits, "toDateInputValue(@note/core/platform/date)を使う").toEqual([]);
  });

  it("除外したファイルは今もある(消えたら除外も外す)", () => {
    for (const f of JST_FIXED) expect(existsSync(join(ROOT, f)), f).toBe(true);
  });
});
