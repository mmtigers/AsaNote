import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { splitStatements } from "../../../../scripts/db/check-schema-safety.mjs";
import { TARGETS } from "../../../../scripts/db/deploy-plan.mjs";

// 退会(Edge Function delete-account。#290)が、共有の本番DBにある Storage のバケットをすべて扱っているか(#484)。
// かでんノートの写真(kaden-photos)だけが退会の削除から漏れ、退会した人の写真のファイルが残っていた。
// 新しいアプリがバケットを足したら、ここが失敗して、退会の削除にも足すことを思い出させる(docs/NEW_APP.md「4. DB」)。
const ROOT = resolve(import.meta.dirname, "../../../../");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf-8");
const DELETE_ACCOUNT = "supabase/functions/delete-account/index.ts";

// おやノートは、おやノート専用の Supabase プロジェクト(別の本番DB。db-deploy-oya.yml)を使うので、
// 共有の本番DBへデプロイする delete-account の対象ではない(docs/MONOREPO.md の CI / DB 反映)。
const OWN_PROJECT_SCHEMAS = new Set(["apps/oya/supabase/schema.sql"]);

/** schema.sql の `insert into storage.buckets ... values ('<id>', ...)` に出てくるバケットの id。 */
function bucketsInSchema(sql: string): string[] {
  return (splitStatements(sql) as string[])
    .filter((stmt) => /^insert into storage\.buckets\b/i.test(stmt))
    .flatMap((stmt) => [...stmt.matchAll(/\bvalues\s*\(\s*'([^']+)'/gi)].map((m) => String(m[1])));
}

/** delete-account が Storage から消すバケット(`const X_BUCKET = "..."` で、`.storage.from(X_BUCKET)` に使っているもの)。 */
function bucketsDeletedOnAccountDelete(source: string): string[] {
  const consts = [...source.matchAll(/^const ([A-Z_]+_BUCKET) = "([^"]+)";/gm)];
  return consts
    .filter(([, name]) => new RegExp(`\\.storage\\.from\\(${name}\\)\\.remove\\(`).test(source))
    .map(([, , bucket]) => String(bucket));
}

describe("bucketsInSchema / bucketsDeletedOnAccountDelete(読み取りの確認)", () => {
  it("バケットの登録を読み取る(コメントの中は読まない)", () => {
    const sql = `
      -- insert into storage.buckets (id, name) values ('commented-out', 'x');
      insert into storage.buckets (id, name, public)
      values ('a-photos', 'a-photos', false)
      on conflict (id) do nothing;
      create table if not exists a_x (id int);`;
    expect(bucketsInSchema(sql)).toEqual(["a-photos"]);
  });

  it("定数を定義しただけで remove に使っていないバケットは、消していないと見なす", () => {
    const src = `const A_BUCKET = "a";\nconst B_BUCKET = "b";\nawait db.storage.from(A_BUCKET).remove(paths);`;
    expect(bucketsDeletedOnAccountDelete(src)).toEqual(["a"]);
  });
});

describe("退会の削除が扱う Storage のバケット(#484)", () => {
  it("apps/*/supabase/schema.sql は、共有の本番DBへの適用の対象か、別のプロジェクト(おやノート)のどちらか", () => {
    const targetFiles = new Set(TARGETS.map((t: { file: string }) => t.file));
    const appSchemas = readdirSync(resolve(ROOT, "apps"))
      .map((app) => `apps/${app}/supabase/schema.sql`)
      .filter((f) => existsSync(resolve(ROOT, f)));
    expect(appSchemas.length).toBeGreaterThanOrEqual(9);
    for (const f of appSchemas) {
      expect(targetFiles.has(f) || OWN_PROJECT_SCHEMAS.has(f), f).toBe(true);
    }
  });

  it("共有の本番DBの schema.sql が登録するバケットと、退会で消すバケットが一致する", () => {
    const inSchemas = TARGETS.flatMap((t: { file: string }) => bucketsInSchema(read(t.file)));
    const deleted = bucketsDeletedOnAccountDelete(read(DELETE_ACCOUNT));
    // このテストが空振りしない(読み取りが壊れて両方が空になっても通らない)。
    expect(inSchemas).toContain("kaden-photos");
    expect([...new Set(deleted)].sort(), `${DELETE_ACCOUNT} が消すバケット`).toEqual([...new Set(inSchemas)].sort());
  });
});
