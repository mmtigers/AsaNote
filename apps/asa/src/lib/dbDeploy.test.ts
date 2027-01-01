import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { TARGETS, planDeploy } from "../../../../scripts/db/deploy-plan.mjs";

// 本番DBへの適用(#360)。4本のワークフローを1本にまとめ、順序(正 → よるノート → さくひん → ゆめ)と
// 「何を流すか」を、YAML の外のスクリプトに出した。本番へ流す前に、ここで挙動を確かめる。
const ROOT = resolve(import.meta.dirname, "../../../../");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf-8");
const ROOT_FILE = "supabase/schema.sql";
const YORU = "apps/yoru/supabase/schema.sql";
const SAKUHIN = "apps/sakuhin/supabase/schema.sql";
const YUME = "apps/yume/supabase/schema.sql";
const GOHAN = "apps/gohan/supabase/schema.sql";
const IE = "apps/ie/supabase/schema.sql";
const KADEN = "apps/kaden/supabase/schema.sql";
const OSAKE = "apps/osake/supabase/schema.sql";
const EIGA = "apps/eiga/supabase/schema.sql";
const TABI = "apps/tabi/supabase/schema.sql";
const ENABLED = { SAKUHIN_DB_DEPLOY_ENABLED: "true", YUME_DB_DEPLOY_ENABLED: "true", GOHAN_DB_DEPLOY_ENABLED: "true", IE_DB_DEPLOY_ENABLED: "true", KADEN_DB_DEPLOY_ENABLED: "true", OSAKE_DB_DEPLOY_ENABLED: "true", EIGA_DB_DEPLOY_ENABLED: "true", TABI_DB_DEPLOY_ENABLED: "true" };

describe("planDeploy(何を流すか)", () => {
  it("適用の順は 正 → よるノート → さくひん → ゆめ → ごはん", () => {
    expect(TARGETS.map((t) => t.id)).toEqual(["root", "yoru", "sakuhin", "yume", "gohan", "ie", "kaden", "osake", "eiga", "tabi"]);
  });

  it("3つの schema を同時に変えても、変更の並びに関わらず 正 → アプリ の順になる", () => {
    const plan = planDeploy({ event: "push", changedFiles: [YUME, SAKUHIN, YORU, ROOT_FILE], env: ENABLED });
    expect(plan.apply).toEqual(["root", "yoru", "sakuhin", "yume"]);
    expect(plan.skipped).toEqual([]);
  });

  it("push では、変更があった schema だけを流す", () => {
    expect(planDeploy({ event: "push", changedFiles: [YORU, "README.md"], env: ENABLED }).apply).toEqual(["yoru"]);
    expect(planDeploy({ event: "push", changedFiles: [ROOT_FILE], env: ENABLED }).apply).toEqual(["root"]);
    expect(planDeploy({ event: "push", changedFiles: ["apps/oya/supabase/schema.sql"], env: ENABLED }).apply).toEqual([]);
  });

  it("差が分からない(null)ときは、すべてを対象にする(schema は何度流しても同じ結果)", () => {
    expect(planDeploy({ event: "push", changedFiles: null, env: ENABLED }).apply).toEqual(["root", "yoru", "sakuhin", "yume", "gohan", "ie", "kaden", "osake", "eiga", "tabi"]);
  });

  it("さくひん・ゆめは、リポジトリ変数が true になるまで流さず、流さなかった理由を返す", () => {
    const plan = planDeploy({ event: "push", changedFiles: [ROOT_FILE, SAKUHIN, YUME], env: { YUME_DB_DEPLOY_ENABLED: "yes" } });
    expect(plan.apply).toEqual(["root"]);
    expect(plan.skipped.map((s) => s.id)).toEqual(["sakuhin", "yume"]);
    expect(plan.skipped[0]?.reason).toContain("SAKUHIN_DB_DEPLOY_ENABLED");
    expect(planDeploy({ event: "push", changedFiles: [SAKUHIN], env: { SAKUHIN_DB_DEPLOY_ENABLED: "true" } }).apply).toEqual(["sakuhin"]);
  });

  it("手動実行は、all なら全部(順序どおり)、1つ指定ならその1つ。未稼働のアプリは手動でも流さない", () => {
    expect(planDeploy({ event: "workflow_dispatch", requested: "all", changedFiles: null, env: ENABLED }).apply).toEqual(["root", "yoru", "sakuhin", "yume", "gohan", "ie", "kaden", "osake", "eiga", "tabi"]);
    expect(planDeploy({ event: "workflow_dispatch", requested: "yoru", changedFiles: null, env: {} }).apply).toEqual(["yoru"]);
    expect(planDeploy({ event: "workflow_dispatch", requested: "yume", changedFiles: null, env: {} }).apply).toEqual([]);
    expect(planDeploy({ event: "workflow_dispatch", requested: "yume", changedFiles: null, env: ENABLED }).apply).toEqual(["yume"]);
    expect(planDeploy({ event: "workflow_dispatch", requested: "gohan", changedFiles: null, env: {} }).apply).toEqual([]);
    expect(() => planDeploy({ event: "workflow_dispatch", requested: "oya", changedFiles: null })).toThrow();
  });
});

describe("deploy-plan.mjs の CLI(git の差分から決める)", () => {
  function git(cwd: string, ...args: string[]) {
    const r = spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf-8" });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim();
  }
  function run(cwd: string, env: Record<string, string>) {
    const out = join(cwd, "gh-output");
    writeFileSync(out, "");
    const r = spawnSync("node", [resolve(ROOT, "scripts/db/deploy-plan.mjs")], { cwd, env: { PATH: process.env.PATH ?? "", GITHUB_OUTPUT: out, ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf-8" });
    expect(r.status, r.stderr).toBe(0);
    return readFileSync(out, "utf-8").trim();
  }

  it("前回の成功時点からの差で決める(間のコミットの変更も拾う)。基準が無い・履歴に無いときはすべて", () => {
    const dir = mkdtempSync(join(tmpdir(), "dbdeploy-"));
    git(dir, "init", "-q", "-b", "main");
    const put = (p: string, body: string) => {
      const f = join(dir, p);
      spawnSync("mkdir", ["-p", join(f, "..")]);
      writeFileSync(f, body);
    };
    put("a.txt", "0");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "base");
    const base = git(dir, "rev-parse", "HEAD");
    // 取り消された中間の実行: ここでの変更(ゆめ)が、次の実行で失われないこと。
    put(YUME, "1");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "mid: yume");
    put(ROOT_FILE, "1");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "head: root");
    const head = git(dir, "rev-parse", "HEAD");
    const env = { EVENT_NAME: "push", HEAD_SHA: head, YUME_DB_DEPLOY_ENABLED: "true" };

    expect(run(dir, { ...env, BASE_SHA: base })).toBe("targets=root yume");
    expect(run(dir, { ...env, BASE_SHA: head })).toBe("targets=");
    expect(run(dir, { ...env, BASE_SHA: "" })).toBe("targets=root yoru yume");
    expect(run(dir, { ...env, BASE_SHA: "0".repeat(40) })).toBe("targets=root yoru yume");
    expect(run(dir, { EVENT_NAME: "workflow_dispatch", TARGETS: "yoru", HEAD_SHA: head })).toBe("targets=yoru");
  });
});

describe("apply-schemas.sh(どう流すか)", () => {
  // psql と node(安全検査)を差し替えて、呼ばれた順と引数を記録する。
  function setup(opts: { failOn?: string; unsafe?: string } = {}) {
    const dir = mkdtempSync(join(tmpdir(), "dbdeploy-sh-"));
    const log = join(dir, "calls.log");
    writeFileSync(log, "");
    const fake = (name: string, body: string) => {
      writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(dir, name), 0o755);
    };
    fake("psql", `echo "psql $*" >> "${log}"\n${opts.failOn ? `case "$*" in *${opts.failOn}*) exit 3;; esac` : ""}`);
    fake("node", `echo "node $*" >> "${log}"\n${opts.unsafe ? `case "$*" in *"check-schema-safety.mjs ${opts.unsafe} "*) exit 4;; esac` : ""}`);
    const run = (args: string[], env: Record<string, string> = { SUPABASE_DB_URL: "postgres://x" }) => {
      const r = spawnSync("bash", [resolve(ROOT, "scripts/db/apply-schemas.sh"), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf-8" });
      const calls = readFileSync(log, "utf-8").trim().split("\n").filter(Boolean);
      return { status: r.status, calls, out: r.stdout + r.stderr };
    };
    return run;
  }
  const psqlFiles = (calls: string[]) => calls.filter((c) => c.startsWith("psql")).map((c) => c.split("--file ")[1]);

  it("引数の順に依らず、正 → よるノート → さくひん → ゆめ → ごはん の順に、各ファイルを single-transaction・ON_ERROR_STOP で流す", () => {
    const { status, calls } = setup()(["tabi", "eiga", "osake", "kaden", "ie", "gohan", "yume", "yoru", "root", "sakuhin"]);
    expect(status).toBe(0);
    expect(psqlFiles(calls)).toEqual([ROOT_FILE, YORU, SAKUHIN, YUME, GOHAN, IE, KADEN, OSAKE, EIGA, TABI]);
    for (const c of calls.filter((x) => x.startsWith("psql"))) expect(c).toContain("--set ON_ERROR_STOP=1 --single-transaction");
  });

  it("安全検査は、何かを適用する前に、対象のすべてで行う(正も、データを失う文が無いことを見る。#705)", () => {
    const { calls } = setup()(["root", "yoru", "yume"]);
    const firstPsql = calls.findIndex((c) => c.startsWith("psql"));
    const checks = calls.slice(0, firstPsql);
    expect(checks).toEqual([`node scripts/db/check-schema-safety.mjs root ${ROOT_FILE}`, `node scripts/db/check-schema-safety.mjs yoru ${YORU}`, `node scripts/db/check-schema-safety.mjs yume ${YUME}`]);
    expect(calls.slice(firstPsql).every((c) => c.startsWith("psql"))).toBe(true);
  });

  it("安全検査が1つでも落ちたら、何も適用しない(正も流さない)", () => {
    const { status, calls } = setup({ unsafe: "yume" })(["root", "yoru", "yume"]);
    expect(status).not.toBe(0);
    expect(psqlFiles(calls)).toEqual([]);
    const root = setup({ unsafe: "root" })(["root", "yoru"]);
    expect(root.status).not.toBe(0);
    expect(psqlFiles(root.calls)).toEqual([]);
  });

  it("あるファイルの適用が失敗したら、後続は流さない(アプリは共通表が前提)", () => {
    const { status, calls } = setup({ failOn: "supabase/schema.sql" })(["root", "yoru"]);
    expect(status).not.toBe(0);
    expect(psqlFiles(calls)).toEqual([ROOT_FILE]);
    const second = setup({ failOn: "apps/yoru" })(["root", "yoru", "sakuhin"]);
    expect(psqlFiles(second.calls)).toEqual([ROOT_FILE, YORU]);
  });

  it("対象なしなら何もしない。Secret 未設定・知らない対象は、何も流さずに失敗する", () => {
    const run = setup();
    expect(run([]).status).toBe(0);
    expect(run([]).calls).toEqual([]);
    const noSecret = run(["root"], {});
    expect(noSecret.status).not.toBe(0);
    expect(noSecret.out).toContain("SUPABASE_DB_URL");
    const unknown = run(["root", "oya"]);
    expect(unknown.status).not.toBe(0);
    expect(psqlFiles(unknown.calls)).toEqual([]);
  });

  it("deploy-plan.mjs の TARGETS(順・パス・検査の対象)と、スクリプトの ORDER が一致している", () => {
    const sh = read("scripts/db/apply-schemas.sh");
    const entries = [...sh.matchAll(/^\s+"(\w+)\|([^|]+)\|(\w*)"$/gm)].map((m) => ({ id: m[1], file: m[2], safety: m[3] || "" }));
    expect(entries).toEqual(TARGETS.map((t) => ({ id: t.id, file: t.file, safety: t.id })));
  });
});

describe("db-deploy-production.yml", () => {
  const yml = read(".github/workflows/db-deploy-production.yml");

  it("旧4本は無く、おやノート(別DB)だけ別のまま", () => {
    for (const f of ["db-deploy.yml", "db-deploy-yoru.yml", "db-deploy-sakuhin.yml", "db-deploy-yume.yml"]) {
      expect(() => read(`.github/workflows/${f}`), f).toThrow();
    }
    expect(read(".github/workflows/db-deploy-oya.yml")).toContain("name:");
  });

  it("4つの schema の変更で動き、自分自身のパスは含めない(切り替えの PR が本番に適用されないように)", () => {
    const paths = [...yml.slice(yml.indexOf("paths:"), yml.indexOf("workflow_dispatch:")).matchAll(/- "([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual(TARGETS.map((t) => t.file));
    expect(paths.join()).not.toContain(".github");
  });

  it("途中で打ち切らない直列の group で、手動実行では対象を選べる", () => {
    expect(yml).toMatch(/concurrency:\s*\n\s*group:\s*db-deploy-production\s*\n\s*cancel-in-progress:\s*false/);
    expect(yml).toMatch(/options:\s*\[all, root, yoru, sakuhin, yume, gohan, ie, kaden, osake, eiga, tabi\]/);
  });

  it("push では、前回の成功した push の実行を基準にする(取り消し・失敗した分を取りこぼさない)", () => {
    expect(yml).toContain("event=push&status=success");
    expect(yml).toContain("fetch-depth: 0");
    expect(yml).toMatch(/BASE_SHA:\s*\$\{\{\s*steps\.base\.outputs\.sha\s*\}\}/);
    expect(yml).toMatch(/permissions:\s*\n\s*contents:\s*read\s*\n\s*actions:\s*read/);
  });

  it("適用は、計画の結果(targets)があるときだけ apply-schemas.sh で行い、有効化の変数を計画へ渡している", () => {
    expect(yml).toMatch(/if:\s*steps\.plan\.outputs\.targets != ''/);
    expect(yml).toContain("bash scripts/db/apply-schemas.sh $TARGETS");
    expect(yml).toContain("vars.SAKUHIN_DB_DEPLOY_ENABLED");
    expect(yml).toContain("vars.YUME_DB_DEPLOY_ENABLED");
    expect(yml).toContain("secrets.SUPABASE_DB_URL");
  });
});

describe("本番DBへの適用の前の、人の承認(#710)", () => {
  // gh を差し替え、API の応答を本物の jq で絞り込ませる(null は API の失敗)。
  const run = (response: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), "dbdeploy-gate-"));
    writeFileSync(join(dir, "res.json"), JSON.stringify(response));
    writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash\n${response === null ? "exit 1" : `[ "$1 $2 $3" = "api repos/o/r/environments/production-db --jq" ] || exit 9\njq -r "$4" "${dir}/res.json"`}\n`);
    chmodSync(join(dir, "gh"), 0o755);
    const r = spawnSync("bash", [resolve(ROOT, "scripts/db/check-approval-gate.sh"), "production-db"], {
      env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: "o/r" } as unknown as NodeJS.ProcessEnv,
      encoding: "utf-8",
    });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  const reviewers = (n: number) => ({ type: "required_reviewers", reviewers: Array.from({ length: n }, () => ({ type: "User" })) });

  it("承認者がいれば通す", () => {
    expect(run({ protection_rules: [{ type: "branch_policy" }, reviewers(1)] }).status).toBe(0);
  });

  it("承認者がいない・ほかの保護だけ・確かめられないときは、適用しない側に倒す", () => {
    for (const res of [{ protection_rules: [] }, {}, { protection_rules: [{ type: "branch_policy" }] }, { protection_rules: [reviewers(0)] }, null]) {
      const r = run(res);
      expect(r.status, JSON.stringify(res)).not.toBe(0);
      expect(r.out).toContain("Required reviewers");
    }
  });

  it("本番DBの Secret を使うワークフローは、どれも承認を通り、Secret を使う前に承認者を確かめる", () => {
    const dir = resolve(ROOT, ".github/workflows");
    const users = readdirSync(dir).filter((f) => /secrets\.(OYA_)?SUPABASE_DB_URL/.test(read(`.github/workflows/${f}`)));
    expect(users.sort()).toEqual(["db-deploy-oya.yml", "db-deploy-production.yml"]);
    for (const f of users) {
      const yml = read(`.github/workflows/${f}`);
      expect(yml, f).toMatch(/^ {4}environment: production-db$/m);
      expect(yml, f).toMatch(/^ {2}actions: read$/m);
      const gate = yml.indexOf("run: bash scripts/db/check-approval-gate.sh production-db");
      expect(gate, f).toBeGreaterThan(yml.indexOf("actions/checkout@"));
      expect(gate, f).toBeLessThan(yml.search(/secrets\.(OYA_)?SUPABASE_DB_URL/));
    }
  });
});
