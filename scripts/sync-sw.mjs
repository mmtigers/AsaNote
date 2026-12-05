#!/usr/bin/env node
// 各アプリの Service Worker(apps/<app>/public/sw.js)を、雛形(scripts/sw/)から生成する(#358)。
//
// sw.js は6アプリにコピーされていて、あさノートだけ修正が入らないまま古い形で残っていた。
// 雛形(sw.template.js・push.template.js)を正にし、アプリごとの違い(キャッシュ名・先頭のコメント・Push の有無と文言)は
// scripts/sw/apps.mjs に置く。生成物はコミットする(public/ に置く静的ファイルなので、ビルド時に作る必要は無い)。
// 雛形か設定を直したのに生成し忘れたら、CI(各アプリの swSync.test.ts)が失敗する。
//
//   node scripts/sync-sw.mjs           全アプリの sw.js を作り直す(雛形・設定を直したあとに実行する)
//   node scripts/sync-sw.mjs --check   ずれていないかを確かめる(ずれていたら終了コード1)
//
// 生成した sw.js は直接編集しない。

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SW_APPS } from "./sw/apps.mjs";

export const TEMPLATE = "scripts/sw/sw.template.js";
export const PUSH_TEMPLATE = "scripts/sw/push.template.js";
export const swPath = (app) => `apps/${app}/public/sw.js`;

function assertPlain(app, name, value) {
  // 文字列リテラルへそのまま差し込むので、壊す文字は受け付けない。
  if (typeof value !== "string" || /["\\\n]/.test(value)) {
    throw new Error(`${app} の ${name} に、使えない文字(" \\ 改行)か、文字列でない値が入っています`);
  }
}

/**
 * アプリの sw.js の中身を、雛形と設定から組み立てる。
 * @param {{ template: string, pushTemplate: string }} sources 雛形の中身
 * @param {string} app apps.mjs のキー
 * @param {typeof SW_APPS} [apps]
 */
export function renderSw({ template, pushTemplate }, app, apps = SW_APPS) {
  const config = apps[app];
  if (!config) throw new Error(`${app} は scripts/sw/apps.mjs にありません`);
  assertPlain(app, "cacheName", config.cacheName);
  if (!Array.isArray(config.header) || config.header.length === 0) throw new Error(`${app} の header がありません`);

  let out = template
    .replace("{{HEADER}}", () => config.header.map((line) => `// ${line}`).join("\n"))
    .replace("{{CACHE_NAME}}", () => JSON.stringify(config.cacheName));
  if (config.push) {
    assertPlain(app, "push.title", config.push.title);
    assertPlain(app, "push.body", config.push.body);
    out +=
      "\n" +
      pushTemplate.replace("{{PUSH_TITLE}}", () => config.push.title).replace("{{PUSH_BODY}}", () => config.push.body);
  }
  if (out.includes("{{")) throw new Error(`${app} の sw.js に、差し込まれなかった {{…}} が残っています`);
  return out;
}

async function readOrNull(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function loadSources(root) {
  return {
    template: await readFile(join(root, TEMPLATE), "utf8"),
    pushTemplate: await readFile(join(root, PUSH_TEMPLATE), "utf8"),
  };
}

/**
 * コミットされた sw.js が、生成結果と同一かを、アプリごとに返す。
 * @param {string} root リポジトリのルート
 * @param {string[]} [only] 対象のアプリ(省略で全アプリ)
 * @returns {Promise<{ app: string, inSync: boolean, reason: string | null }[]>}
 */
export async function checkSw(root, only = Object.keys(SW_APPS)) {
  const sources = await loadSources(root);
  const results = [];
  for (const app of only) {
    const expected = renderSw(sources, app);
    const actual = await readOrNull(join(root, swPath(app)));
    if (actual === null) results.push({ app, inSync: false, reason: `${swPath(app)} がありません` });
    else if (actual !== expected) results.push({ app, inSync: false, reason: `${swPath(app)} が、雛形から作った結果と違います` });
    else results.push({ app, inSync: true, reason: null });
  }
  return results;
}

/** 全アプリの sw.js を作り直す。 */
export async function syncSw(root, only = Object.keys(SW_APPS)) {
  const sources = await loadSources(root);
  for (const app of only) await writeFile(join(root, swPath(app)), renderSw(sources, app));
}

async function main(argv) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (argv.includes("--check")) {
    const bad = (await checkSw(root)).filter((r) => !r.inSync);
    if (bad.length === 0) {
      console.log("全アプリの public/sw.js は、雛形から作った結果と同一です。");
      return 0;
    }
    for (const { reason } of bad) {
      console.error(`::error::${reason}。雛形(scripts/sw/)か設定を直したら、'node scripts/sync-sw.mjs' で作り直してください(sw.js は直接編集しない)。`);
    }
    return 1;
  }
  await syncSw(root);
  console.log(`${Object.keys(SW_APPS).length} 個の public/sw.js を、${TEMPLATE} から生成しました。`);
  return 0;
}

// テストから import されたときは実行しない。
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(await main(process.argv.slice(2)));
}
