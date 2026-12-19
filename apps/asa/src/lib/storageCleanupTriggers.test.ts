import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { STORAGE_REFERENCES } from "../../../../supabase/functions/_shared/storageCleanupHandler";
import { splitStatements } from "../../../../scripts/db/check-schema-safety.mjs";
import { TARGETS } from "../../../../scripts/db/deploy-plan.mjs";

// 写真の実体の後片づけ(#492)の配線: 共有の本番DBの Storage のバケットごとに、
//   1. 写真のパスを持つ表に、消す予定へ入れるトリガー(storage_cleanup_enqueue)があること
//   2. Edge Function(cleanup-storage)が「まだ使われているか」を確かめる表・列(STORAGE_REFERENCES)が、トリガーと一致すること
// を確かめる。トリガーが無いバケットは、家族が付けた写真や連鎖で消えた行の写真が残る。一覧から漏れた表があると、
// まだ使われている写真を消しうる。新しいバケットを足したら、ここが失敗して、両方に足すことを思い出させる(docs/NEW_APP.md「4. DB」)。
const ROOT = resolve(import.meta.dirname, "../../../../");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf-8");

interface CleanupTrigger {
  name: string;
  table: string;
  bucket: string;
  columns: string[];
  updateColumns: string[];
}

/** schema.sql の `create trigger ... after update of <列> or delete on <表> ... execute function storage_cleanup_enqueue('<バケット>', '<列>', ...)`。 */
function cleanupTriggersInSchema(sql: string): CleanupTrigger[] {
  return (splitStatements(sql) as string[]).flatMap((stmt) => {
    const m = /^create trigger (\S+) after update of ([a-z0-9_, ]+) or delete on (?:public\.)?([a-z0-9_]+) for each row execute function (?:public\.)?storage_cleanup_enqueue\(([^)]*)\)$/i.exec(stmt);
    if (!m) return [];
    const args = [...String(m[4]).matchAll(/'([^']+)'/g)].map((a) => String(a[1]));
    return [
      {
        name: String(m[1]),
        table: String(m[3]),
        bucket: String(args[0]),
        columns: args.slice(1),
        updateColumns: String(m[2]).split(",").map((c) => c.trim()),
      },
    ];
  });
}

/** schema.sql の `insert into storage.buckets ... values ('<id>', ...)` に出てくるバケットの id。 */
function bucketsInSchema(sql: string): string[] {
  return (splitStatements(sql) as string[])
    .filter((stmt) => /^insert into storage\.buckets\b/i.test(stmt))
    .flatMap((stmt) => [...stmt.matchAll(/\bvalues\s*\(\s*'([^']+)'/gi)].map((m) => String(m[1])));
}

const schemas = TARGETS.map((t: { file: string }) => read(t.file));
const triggers = schemas.flatMap(cleanupTriggersInSchema);

describe("cleanupTriggersInSchema(読み取りの確認)", () => {
  it("トリガーの表・バケット・列を読み取る(コメントの中は読まない)", () => {
    const sql = `
      -- create trigger x after update of a or delete on b for each row execute function storage_cleanup_enqueue('z', 'a');
      drop trigger if exists a_t_storage_cleanup on a_t;
      create trigger a_t_storage_cleanup
        after update of p1, p2 or delete on a_t
        for each row execute function storage_cleanup_enqueue('a-photos', 'p1', 'p2');`;
    expect(cleanupTriggersInSchema(sql)).toEqual([
      { name: "a_t_storage_cleanup", table: "a_t", bucket: "a-photos", columns: ["p1", "p2"], updateColumns: ["p1", "p2"] },
    ]);
  });
});

describe("写真の実体の後片づけの配線(#492)", () => {
  it("共有の本番DBのバケットには、どれも後片づけのトリガーがあり、Edge Function の参照の一覧にもある", () => {
    const buckets = [...new Set(schemas.flatMap(bucketsInSchema))].sort();
    // 空振りしない(読み取りが壊れて両方が空になっても通らない)。
    expect(buckets).toContain("osake-labels");
    expect([...new Set(triggers.map((t) => t.bucket))].sort()).toEqual(buckets);
    expect(Object.keys(STORAGE_REFERENCES).sort()).toEqual(buckets);
  });

  it("トリガーが見る表・列と、Edge Function が「まだ使われているか」を確かめる表・列が一致する", () => {
    const fromTriggers = triggers.flatMap((t) => t.columns.map((c) => `${t.bucket}:${t.table}.${c}`)).sort();
    const fromHandler = Object.entries(STORAGE_REFERENCES)
      .flatMap(([bucket, refs]) => refs.map((r) => `${bucket}:${r.table}.${r.column}`))
      .sort();
    expect(fromTriggers).toEqual(fromHandler);
  });

  it("パスの差し替え(update)でも、同じ列で古いパスを登録する", () => {
    for (const t of triggers) expect(t.updateColumns, t.name).toEqual(t.columns);
  });
});
