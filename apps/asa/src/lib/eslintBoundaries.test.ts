import { resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// 依存の向きの lint(eslint.base.mjs の appBoundaries / coreBoundaries。#365)が、違反を実際に検出することの確認。
// ルールを緩めたり、設定の組み立てを壊したりして、静かに効かなくなるのを防ぐ。
const ROOT = resolve(import.meta.dirname, "../../../..");

const eslints = new Map<string, ESLint>();
async function messagesFor(pkg: string, file: string, code: string): Promise<string[]> {
  const cwd = resolve(ROOT, pkg);
  let eslint = eslints.get(cwd);
  if (!eslint) {
    eslint = new ESLint({ cwd });
    eslints.set(cwd, eslint);
  }
  const [result] = await eslint.lintText(code, { filePath: resolve(cwd, file) });
  return (result?.messages ?? []).filter((m) => m.ruleId === "no-restricted-imports").map((m) => m.message);
}

const TIMEOUT = 60_000;

describe("依存の向きの lint: アプリ", () => {
  it("正しい import は通る", async () => {
    const ok = 'import { ChildName } from "@note/core/family/components/ChildName";\nimport { x } from "@/lib/x";\nimport { y } from "./y";\n';
    expect(await messagesFor("apps/asa", "src/a.tsx", ok)).toEqual([]);
    expect(await messagesFor("apps/yoru", "src/a.tsx", 'import { y } from "@note/core/childRecord/liaisonMemo";')).toEqual([]);
  }, TIMEOUT);

  it.each([
    ["ほかのアプリ(相対)", 'import { a } from "../../../yoru/src/lib/a";'],
    ["ほかのアプリ(apps/)", 'import { a } from "../../../../apps/yoru/src/lib/a";'],
    ["core の src へ直接", 'import { a } from "@note/core/src/platform/date";'],
    ["core の相対パス", 'import { a } from "../../../../packages/core/src/platform/date";'],
    ["層を通さない旧パス", 'import { a } from "@note/core/date";'],
  ])("%s は弾かれる", async (_n, code) => {
    expect((await messagesFor("apps/asa", "src/lib/x.ts", code)).length, code).toBeGreaterThan(0);
  }, TIMEOUT);

  it.each(["kaden", "yume", "oya", "sakuhin"])("%s は childRecord を使えない(使うのはあさノート・よるノートだけ)", async (app) => {
    const code = 'import { a } from "@note/core/childRecord/liaisonMemo";';
    expect((await messagesFor(`apps/${app}`, "src/lib/x.ts", code)).length).toBe(1);
    expect(await messagesFor(`apps/${app}`, "src/lib/x.ts", 'import { a } from "@note/core/platform/date";')).toEqual([]);
  }, TIMEOUT);
});

describe("依存の向きの lint: core", () => {
  const lint = (file: string, code: string) => messagesFor("packages/core", file, code);

  it("正しい向き(childRecord → family → platform)は通る", async () => {
    expect(await lint("src/childRecord/a.ts", 'import { a } from "../family/types/group";\nimport { b } from "../platform/date";')).toEqual([]);
    expect(await lint("src/family/a.ts", 'import { b } from "../platform/date";')).toEqual([]);
    expect(await lint("src/family/components/A.tsx", 'import { b } from "../db/children";')).toEqual([]);
  }, TIMEOUT);

  it.each([
    ["アプリの @/", "src/platform/a.ts", 'import { a } from "@/lib/a";'],
    ["アプリ(apps/)", "src/platform/a.ts", 'import { a } from "../../../../apps/asa/src/lib/a";'],
    ["自分自身の公開パス", "src/childRecord/a.ts", 'import { a } from "@note/core/platform/date";'],
    ["platform → family", "src/platform/a.ts", 'import { a } from "../family/types/group";'],
    ["platform → childRecord", "src/platform/components/A.tsx", 'import { a } from "../../childRecord/liaisonMemo";'],
    ["family → childRecord", "src/family/a.ts", 'import { a } from "../childRecord/liaisonMemo";'],
    ["family/db → components", "src/family/db/a.ts", 'import { A } from "../components/ChildAvatar";'],
    ["family/group → components", "src/family/group/a.ts", 'import { A } from "../components/ChildAvatar";'],
  ])("%s は弾かれる", async (_n, file, code) => {
    expect((await lint(file, code)).length, code).toBeGreaterThan(0);
  }, TIMEOUT);
});
