import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// core の依存の向きの回帰テスト(#365)。層の向きは eslint(eslint.base.mjs)が見る。ここは lint で表せない「静的 import だけ」「型の置き場所」の回帰を守る。
const read = (p: string) => readFileSync(resolve(import.meta.dirname, p), "utf-8");
const importsOf = (p: string) => [...read(p).matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g)].map((m) => m[1] ?? "");

describe("依存の向き(#365)", () => {
  it.each(["platform/clientErrors.ts", "platform/localStorageStore.ts"])("%s は、Supabase の SDK へ静的に依存しない(DB を持たないアプリのバンドルに入るため)", (file) => {
    const statics = importsOf(file);
    expect(statics.filter((s) => s.includes("supabase") || s.includes("db/shared")), file).toEqual([]);
  });

  it.each(["family/db/childProfile.ts", "family/db/childProfileForm.ts", "family/db/children.ts", "family/db/groups.ts", "family/group/useChildrenAdmin.ts", "family/group/useGroupAdmin.ts", "family/group/runAction.ts"])(
    "%s(データ・ロジック層)は、components(UI)に依存しない",
    (file) => {
      expect(importsOf(file).filter((s) => /(^|\/)components\//.test(s)), file).toEqual([]);
    }
  );

  it("顔写真の入力の型は types にあり、components から再エクスポートされる(既存の import 元の互換)", () => {
    expect(read("family/types/childPhoto.ts")).toContain("export type ChildPhotoChoice");
    expect(read("family/components/ChildPhotoField.tsx")).toContain("export type { ChildPhotoChoice }");
  });
});
