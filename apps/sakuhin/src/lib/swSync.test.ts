// @vitest-environment node
//
// public/sw.js が、雛形(ルートの scripts/sw/)から生成した結果と同一であることを検査する(#358)。
// sw.js は6アプリに同じものを置いていて、あさノートだけ修正が入らないまま古い形で残っていた。
// 雛形か設定(scripts/sw/apps.mjs)を直したのに生成し忘れる、または sw.js を直接編集すると、ここが失敗する
// (直したら `node scripts/sync-sw.mjs`)。
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkSw } from "../../../../scripts/sync-sw.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("public/sw.js(雛形から生成)", () => {
  it("コミットした sw.js が、雛形から作った結果と同一である(ずれたら `node scripts/sync-sw.mjs`)", async () => {
    const results = await checkSw(ROOT, ["sakuhin"]);
    expect(results, JSON.stringify(results)).toEqual([{ app: "sakuhin", inSync: true, reason: null }]);
  });
});
