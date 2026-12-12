import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkReleaseNotes,
  compareVersions,
  coreModulesReachableFrom,
  CORE_PREFIX,
  isUserFacingChange,
  topReleaseVersion,
} from "../../../../scripts/check-release-notes.mjs";

const releases = (v: string) => `export const releases = [\n  {\n    version: "${v}",\n  },\n];`;

const base = {
  changedFiles: ["src/app/page.tsx", "src/data/releases.ts", "package.json"],
  labels: [] as string[],
  skipText: "",
  releasesSource: releases("0.3.0"),
  baseReleasesSource: releases("0.2.1") as string | null,
  packageVersion: "0.3.0",
  lockVersion: "0.3.0",
};

describe("isUserFacingChange", () => {
  it("アプリコード・定数・publicは対象、テスト・生成型・docsは対象外", () => {
    expect(isUserFacingChange("src/app/page.tsx")).toBe(true);
    expect(isUserFacingChange("src/constants/choices.ts")).toBe(true);
    expect(isUserFacingChange("public/sw.js")).toBe(true);
    expect(isUserFacingChange("src/lib/foo.test.ts")).toBe(false);
    expect(isUserFacingChange("src/lib/db/database.types.ts")).toBe(false);
    expect(isUserFacingChange("docs/SPEC.md")).toBe(false);
    expect(isUserFacingChange("src/data/releases.ts")).toBe(false);
  });

  it("packages/core/src の変更も対象(テストは対象外)(#200)", () => {
    expect(CORE_PREFIX).toBe("packages/core/src/");
    expect(isUserFacingChange("packages/core/src/platform/components/BottomNav.tsx")).toBe(true);
    expect(isUserFacingChange("packages/core/src/platform/clientErrors.ts")).toBe(true);
    expect(isUserFacingChange("packages/core/src/platform/clientErrors.test.ts")).toBe(false);
    expect(isUserFacingChange("packages/core/package.json")).toBe(false);
  });
});

describe("version helpers", () => {
  it("先頭のversionを読む", () => {
    expect(topReleaseVersion(releases("1.2.3"))).toBe("1.2.3");
    expect(topReleaseVersion("nothing")).toBeNull();
  });
  it("数値として比較する(0.10.0は0.9.0より新しい)", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("0.3.0", "0.3.0")).toBe(0);
  });
});

describe("checkReleaseNotes", () => {
  it("更新履歴とversionが揃っていれば通る", () => {
    expect(checkReleaseNotes(base).ok).toBe(true);
  });

  it("packages/core の変更だけでも、releases.ts が未更新なら失敗(#200)", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["packages/core/src/platform/components/BottomNav.tsx"] });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain("packages/core/src/platform/components/BottomNav.tsx");
  });

  it("packages/core の変更でも、releases.ts と version を上げれば通る(#200)", () => {
    const r = checkReleaseNotes({
      ...base,
      changedFiles: ["packages/core/src/platform/components/BottomNav.tsx", "src/data/releases.ts", "package.json"],
      releasesSource: releases("1.2.4"),
      packageVersion: "1.2.4",
      lockVersion: "1.2.4",
      baseReleasesSource: releases("1.2.3"),
    });
    expect(r.ok).toBe(true);
  });

  it("packages/core の変更でも、[skip release-note] で例外にできる(#200)", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["packages/core/src/x.ts"], skipText: "[skip release-note]" });
    expect(r.ok).toBe(true);
  });

  it("ユーザー向けの変更があるのに releases.ts が未更新なら失敗", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["src/app/page.tsx", "package.json"] });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("更新されていません");
  });

  it("package.json だけ更新しても失敗(更新履歴が必須)", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["src/lib/x.ts", "package.json"] });
    expect(r.ok).toBe(false);
  });

  it("src/constants の変更も対象", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["src/constants/choices.ts"] });
    expect(r.ok).toBe(false);
  });

  it("releases.ts を触ってもversionが上がっていなければ失敗", () => {
    const r = checkReleaseNotes({ ...base, baseReleasesSource: releases("0.3.0") });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("より新しくありません");
  });

  it("releases.ts と package.json のversionがずれていれば失敗", () => {
    expect(checkReleaseNotes({ ...base, packageVersion: "0.2.1" }).ok).toBe(false);
  });

  it("package-lock.json のversionがずれていれば失敗", () => {
    expect(checkReleaseNotes({ ...base, lockVersion: "0.2.1" }).ok).toBe(false);
  });

  it("ユーザー向けの変更が無ければ(docs・テストのみ)通る", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["docs/SPEC.md", "src/lib/a.test.ts"] });
    expect(r.ok).toBe(true);
  });

  it("no-release-note ラベルで例外にできる", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["src/lib/x.ts"], labels: ["no-release-note"] });
    expect(r.ok).toBe(true);
  });

  it("[skip release-note] で例外にできる(大文字小文字は問わない)", () => {
    const r = checkReleaseNotes({ ...base, changedFiles: ["src/lib/x.ts"], skipText: "fix [Skip Release-Note]" });
    expect(r.ok).toBe(true);
  });

  it("例外指定でもversionの不一致は失敗にする", () => {
    const r = checkReleaseNotes({
      ...base,
      changedFiles: ["src/lib/x.ts"],
      labels: ["no-release-note"],
      packageVersion: "0.2.1",
    });
    expect(r.ok).toBe(false);
  });
});

// #359: core の変更は、そのアプリから届くモジュールのときだけ、そのアプリのユーザー向けの変更として扱う。
describe("coreModulesReachableFrom / 届かない core の変更(#359)", () => {
  // 使い捨てのリポジトリ(packages/core/src と apps/<app>)を作る。
  function fixture(files: Record<string, string>) {
    const root = mkdtempSync(join(tmpdir(), "core-reach-"));
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), body);
    }
    return root;
  }
  const C = "packages/core/src/";
  // 絞れる(null でない)はずのケースで使う。null なら、テストを失敗させる。
  const reachable = (root: string, appDir: string) => {
    const set = coreModulesReachableFrom(root, appDir);
    if (!set) throw new Error("届く core を絞れませんでした(null)");
    return set;
  };

  it("アプリが import する core のモジュールと、そこから相対 import で辿れるものだけが届く", () => {
    const root = fixture({
      "apps/kaden/src/app/page.tsx": 'import { BottomNav } from "@note/core/platform/components/BottomNav";\nimport { a } from "@note/core/a";\nimport { useAuth } from "@note/core/platform/auth";',
      [`${C}platform/components/BottomNav.tsx`]: 'import { helper } from "../helper";\nimport "./nav.css";',
      [`${C}platform/components/nav.css`]: "",
      [`${C}platform/helper.ts`]: 'export * from "./deep/index";',
      [`${C}platform/deep/index.ts`]: "export const x = 1;",
      [`${C}a.ts`]: "export const a = 1;",
      [`${C}platform/auth.tsx`]: "export const useAuth = () => {};",
      [`${C}liaisonMemo.ts`]: 'import { never } from "./never";',
      [`${C}never.ts`]: "",
    });
    const reach = reachable(root, "apps/kaden");
    expect([...reach].sort()).toEqual(
      [`${C}a.ts`, `${C}platform/auth.tsx`, `${C}platform/components/BottomNav.tsx`, `${C}platform/components/nav.css`, `${C}platform/deep/index.ts`, `${C}platform/helper.ts`].sort()
    );
  });

  it("core の中の .json(japanMap.json のようなデータ)の import も辿れる。辿った先に含まれるので、変更は届く変更として数える", () => {
    const root = fixture({
      "apps/kaden/src/app/page.tsx": 'import { m } from "@note/core/map/japan";',
      [`${C}map/japan.ts`]: 'import raw from "./japanMap.json";\nexport const m = raw;',
      [`${C}map/japanMap.json`]: "{}",
      [`${C}map/googlePlaces.ts`]: 'import { m } from "./japan";',
    });
    const reach = reachable(root, "apps/kaden");
    expect([...reach].sort()).toEqual([`${C}map/japan.ts`, `${C}map/japanMap.json`]);
    // japan を使うアプリでも、japan を使う側(googlePlaces)の変更は届かない
    expect(isUserFacingChange(`${C}map/googlePlaces.ts`, reach)).toBe(false);
  });

  it("アプリのテストと e2e だけが使う core は、届いたことにしない(本番の画面に入らない)", () => {
    const root = fixture({
      "apps/kaden/src/app/page.tsx": "export {};",
      "apps/kaden/src/app/page.test.tsx": 'import "@note/core/a";',
      "apps/kaden/e2e/x.spec.ts": 'import "@note/core/a";',
      [`${C}a.ts`]: "",
    });
    expect([...reachable(root, "apps/kaden")]).toEqual([]);
  });

  it("アプリの設定ファイル(next.config.ts など src の外)が使う core も届く", () => {
    const root = fixture({
      "apps/kaden/next.config.ts": 'import { buildContentSecurityPolicy } from "@note/core/platform/csp";',
      "apps/kaden/src/app/page.tsx": "export {};",
      [`${C}platform/csp.ts`]: "",
    });
    expect([...reachable(root, "apps/kaden")]).toEqual([`${C}platform/csp.ts`]);
  });

  it("動的な import(`@note/core/${x}`)や、解決できない import があれば、絞れないので null(=すべての core を対象にする)", () => {
    const dynamic = fixture({ "apps/kaden/src/a.ts": "import(`@note/core/${name}`);", [`${C}a.ts`]: "" });
    expect(coreModulesReachableFrom(dynamic, "apps/kaden")).toBeNull();
    const missing = fixture({ "apps/kaden/src/a.ts": 'import "@note/core/nothing";', [`${C}a.ts`]: "" });
    expect(coreModulesReachableFrom(missing, "apps/kaden")).toBeNull();
    const relMissing = fixture({ "apps/kaden/src/a.ts": 'import "@note/core/a";', [`${C}a.ts`]: 'import "./gone";' });
    expect(coreModulesReachableFrom(relMissing, "apps/kaden")).toBeNull();
  });

  it("届かない core の変更は、ユーザー向けの変更として扱わない。届く core は従来どおり", () => {
    const reach = new Set([`${C}a.ts`]);
    expect(isUserFacingChange(`${C}a.ts`, reach)).toBe(true);
    expect(isUserFacingChange(`${C}liaisonMemo.ts`, reach)).toBe(false);
    // 絞れないとき(null・省略)は、すべての core が対象(従来どおり)。
    expect(isUserFacingChange(`${C}liaisonMemo.ts`, null)).toBe(true);
    expect(isUserFacingChange(`${C}liaisonMemo.ts`)).toBe(true);
    // アプリ自身の変更は、core の届く範囲に関係なく対象。
    expect(isUserFacingChange("src/app/page.tsx", reach)).toBe(true);
  });

  it("kaden が使わない core モジュールの変更では、kaden の更新履歴を求めない(届く core なら求める)", () => {
    const reach = new Set([`${C}a.ts`]);
    const unrelated = checkReleaseNotes({ ...base, changedFiles: [`${C}liaisonMemo.ts`], coreReachable: reach });
    expect(unrelated.ok).toBe(true);
    const related = checkReleaseNotes({ ...base, changedFiles: [`${C}a.ts`], coreReachable: reach });
    expect(related.ok).toBe(false);
    expect(related.errors.join("\n")).toContain(`${C}a.ts`);
  });

  it("実際のリポジトリ: 全アプリで届く範囲を絞れる(import を解決し損ねていない)。よるノートは、kaden が使わない core にも届く", () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
    const reach = Object.fromEntries(
      ["asa", "yoru", "oya", "sakuhin", "yume", "kaden"].map((app) => [app, coreModulesReachableFrom(root, `apps/${app}`)])
    );
    for (const [app, set] of Object.entries(reach)) expect(set, `${app} の core の import を解決できませんでした`).not.toBeNull();
    // 画面の共通部品(ErrorView)は、全アプリが使う。
    for (const set of Object.values(reach)) expect(set).toContain(`${C}platform/components/ErrorView.tsx`);
    // よるノートは、かでんノートより多くの core を使う。
    expect((reach.yoru as Set<string>).size).toBeGreaterThan((reach.kaden as Set<string>).size);
  });
});
