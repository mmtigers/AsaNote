import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_ERROR_APPS } from "@note/core/platform/clientErrorApps";
import { SW_APPS } from "../../../../scripts/sw/apps.mjs";

// 新しいアプリ(apps/<name>/)を足したとき、毎回やる配線の漏れをここで止める(#366。手順は docs/NEW_APP.md)。
// 全アプリに共通で必要なものだけを見る。固有のもの(DB・通知など)は各アプリの README と SPEC にある。
const ROOT = resolve(import.meta.dirname, "../../../../");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf-8");
const apps = readdirSync(resolve(ROOT, "apps"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(resolve(ROOT, "apps", d.name, "package.json")))
  .map((d) => d.name)
  .sort();

// エラーの報告(client_errors)を使わないアプリ。おやノートは専用の Supabase で、client_errors の表が無い(apps/oya/src/app/error.tsx)。
// ほかのアプリはすべて共有の DB を使うので、報告の配線が要る(#485)。
const NO_CLIENT_ERRORS = new Set(["oya"]);

// CI のワークフロー名は、あさノートだけ ci.yml(最初のアプリだったため)。
const ciFile = (app: string) => (app === "asa" ? "ci.yml" : `ci-${app}.yml`);

describe("apps/ の一覧", () => {
  it("アプリが見つかる(このテストが空振りしない)", () => {
    expect(apps.length).toBeGreaterThanOrEqual(6);
  });
});

describe.each(apps)("apps/%s: 新しいアプリの必須の配線", (app) => {
  const dir = `apps/${app}`;

  it.each([
    "package.json",
    "tsconfig.json",
    "eslint.config.mjs",
    "next.config.ts",
    "vitest.config.mts",
    "playwright.config.ts",
    "README.md",
    "src/data/releases.ts",
    "src/app/globalsCss.test.ts",
    "src/lib/appStorageKeys.test.ts",
    "src/lib/swSync.test.ts",
    "public/sw.js",
    "public/manifest.webmanifest",
  ])("%s がある", (file) => {
    expect(existsSync(resolve(ROOT, dir, file)), `${dir}/${file}`).toBe(true);
  });

  it("package.json に、CI(_app-ci.yml)と verify.steps が呼ぶスクリプトがある", () => {
    const scripts = JSON.parse(read(`${dir}/package.json`)).scripts as Record<string, string>;
    for (const s of ["dev", "build", "lint", "test", "test:coverage", "test:e2e"]) {
      expect(scripts[s], `${dir}: scripts.${s}`).toBeTruthy();
    }
  });

  it("CI のワークフローが、共通ジョブ(_app-ci.yml)をこのアプリで呼んでいる", () => {
    const f = `.github/workflows/${ciFile(app)}`;
    expect(existsSync(resolve(ROOT, f)), f).toBe(true);
    const yaml = read(f);
    expect(yaml, f).toContain("uses: ./.github/workflows/_app-ci.yml");
    expect(yaml, f).toContain(`app: ${dir}`);
    // アプリのパスと、共通の入力(scripts / packages / package-lock)で CI が起動する。
    expect(yaml, f).toContain(`"${dir}/**"`);
    expect(yaml, f).toContain('"package-lock.json"');
  });

  it("vercel.json が、関係のない変更でビルドを飛ばすスクリプトを、このアプリのパスで呼んでいる", () => {
    // Vercel の無料枠は1日100デプロイ。1回の push で全アプリのプロジェクトが走るので、飛ばす設定を入れ忘れない(docs/MONOREPO.md「Ignored Build Step」)。
    const f = `${dir}/vercel.json`;
    expect(existsSync(resolve(ROOT, f)), f).toBe(true);
    const cfg = JSON.parse(read(f)) as { ignoreCommand?: string };
    expect(cfg.ignoreCommand, `${f}: ignoreCommand`).toBe(`bash ../../scripts/vercel-ignore-build.sh ${dir}`);
    expect(existsSync(resolve(ROOT, "scripts/vercel-ignore-build.sh"))).toBe(true);
  });

  it("vercel.json が、main・このアプリ用のブランチ・preview-all だけでデプロイを作る", () => {
    // ビルドを飛ばしたデプロイ(CANCELED)も1日100件の上限に数えられるので、記録そのものを作らない
    // (2026-12-12。docs/MONOREPO.md「デプロイを作るブランチ」)。
    const f = `${dir}/vercel.json`;
    const cfg = JSON.parse(read(f)) as { git?: { deploymentEnabled?: unknown } };
    expect(cfg.git?.deploymentEnabled, `${f}: git.deploymentEnabled`).toEqual({
      main: true,
      [`${app}/**`]: true,
      "preview-all/**": true,
      "**": false,
    });
  });

  it("eslint.config.mjs が、依存の向きの lint(appBoundaries。#365)を入れている", () => {
    expect(read(`apps/${app}/eslint.config.mjs`), "appBoundaries").toContain("appBoundaries(");
  });

  it("Service Worker の設定(scripts/sw/apps.mjs)にある", () => {
    expect(Object.keys(SW_APPS), "scripts/sw/apps.mjs の SW_APPS").toContain(app);
  });

  it("verify.steps に載っている(lint / typecheck / test / build)", () => {
    const steps = read(".claude/verify.steps");
    for (const kind of ["lint", "typecheck", "test", "build"]) {
      expect(steps, `${app}-${kind}`).toMatch(new RegExp(`^${app}-${kind} \\| ${dir} \\|`, "m"));
    }
  });

  it("CI が schema の安全検査(check-schema: true)を動かすなら、verify.steps でも同じ位置(lint の直後)で動かす", () => {
    // ローカルの検証が CI より緩いと、「ローカルでは通った」まま PR を出し、CI で初めて落ちる(#493)。
    // 逆に、CI が動かさないのにローカルだけで動かしている状態も、ずれとして止める。
    const yaml = read(`.github/workflows/${ciFile(app)}`);
    const ciChecksSchema = /^\s*check-schema:\s*true\s*$/m.test(yaml);
    const stepNames = read(".claude/verify.steps")
      .split("\n")
      .filter((l) => l.trim() !== "" && !l.trimStart().startsWith("#"))
      .map((l) => l.split("|").map((c) => c.trim()));
    const schemaStep = stepNames.find(([name]) => name === `${app}-schema`);
    if (!ciChecksSchema) {
      expect(schemaStep, `${app}-schema は CI(${ciFile(app)})に無い`).toBeUndefined();
      return;
    }
    expect(schemaStep, `verify.steps に ${app}-schema が無い(${ciFile(app)} は check-schema: true)`).toEqual([
      `${app}-schema`,
      dir,
      "npm run check:schema",
    ]);
    // _app-ci.yml の順(Lint → schema の検査 → typegen)と同じ位置にある。
    const names = stepNames.map(([name]) => name);
    const i = names.indexOf(`${app}-schema`);
    expect(names[i - 1], `${app}-schema の直前`).toBe(`${app}-lint`);
    expect(names[i + 1], `${app}-schema の直後`).toBe(`${app}-typegen`);
  });

  // 以前は error.tsx などに app を手で書いていて、いえノートから複製した3アプリが app="ie" のまま報告し、
  // かでんノートは ClientErrorReporter を置き忘れて何も送っていなかった(#485)。
  it.skipIf(NO_CLIENT_ERRORS.has(app))("エラーの報告(client_errors)を、このアプリの名前で配線している", () => {
    const config = read(`${dir}/src/lib/appConfig.ts`);
    expect(config, "APP_ID").toContain(`export const APP_ID = "${app}-note";`);
    expect(config, "CLIENT_ERROR_APP").toContain("export const CLIENT_ERROR_APP = clientErrorAppOf(APP_ID);");
    expect(CLIENT_ERROR_APPS as readonly string[], "core の CLIENT_ERROR_APPS").toContain(app);

    const files = {
      "src/app/layout.tsx": "<ClientErrorReporter app={CLIENT_ERROR_APP}",
      "src/app/error.tsx": "app={CLIENT_ERROR_APP}",
      "src/app/global-error.tsx": "app={CLIENT_ERROR_APP}",
    };
    for (const [file, wiring] of Object.entries(files)) {
      const src = read(`${dir}/${file}`);
      expect(src, `${dir}/${file}`).toContain(wiring);
      expect(src, `${dir}/${file}: CLIENT_ERROR_APP は appConfig から読む`).toMatch(/import \{[^}]*\bCLIENT_ERROR_APP\b[^}]*\} from "@\/lib\/appConfig";/);
      // app を手で書くと、複製したときに取り違える。
      expect(src, `${dir}/${file}: app を手で書かない`).not.toMatch(/\bapp="/);
    }
    expect(read(`${dir}/src/app/global-error.tsx`), "global-error は core の GlobalErrorView を使う").toContain("<GlobalErrorView");
  });

  it.runIf(NO_CLIENT_ERRORS.has(app))("エラーの報告を使わないアプリは、core の CLIENT_ERROR_APPS に無い(使うなら NO_CLIENT_ERRORS から外す)", () => {
    expect(CLIENT_ERROR_APPS as readonly string[]).not.toContain(app);
  });

  it("docs/MONOREPO.md の CI の表に載っている", () => {
    expect(read("docs/MONOREPO.md"), `${ciFile(app)}`).toContain(`\`${ciFile(app)}\``);
  });
});

describe("docs/NEW_APP.md", () => {
  const doc = read("docs/NEW_APP.md");

  it("手順が指すファイル・スクリプトが実在する", () => {
    for (const p of [
      "scripts/db/check-schema-safety.mjs",
      "scripts/db/test-db.sh",
      "scripts/sw/apps.mjs",
      "scripts/sync-sw.mjs",
      "scripts/check-release-notes.mjs",
      ".github/workflows/_app-ci.yml",
      ".github/workflows/_db-rls-test.yml",
      ".github/workflows/_db-types-check.yml",
      "scripts/db/apply-schemas.sh",
      "apps/asa/docs/push-notifications-setup.md",
      "tsconfig.base.json",
      "eslint.base.mjs",
    ]) {
      expect(doc, p).toContain(p.startsWith(".github/workflows/") ? p.split("/").pop()! : p);
      expect(existsSync(resolve(ROOT, p)), p).toBe(true);
    }
  });

  it("docs/MONOREPO.md から辿れる", () => {
    expect(read("docs/MONOREPO.md")).toContain("docs/NEW_APP.md");
  });
});
