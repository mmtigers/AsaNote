// 本番DBへ適用する schema の「計画」を立てる(#360)。db-deploy-production.yml が呼ぶ。
// 本番DB(SUPABASE_DB_URL)は、共通表の正(ルートの supabase/schema.sql)と、各アプリの schema.sql が同じ DB を共有する。
// アプリの schema は共通表を前提にするので、**正 → よるノート → さくひん → ゆめ → ごはん** の順に適用する。
// この順序と「どれを流すか」の判断を、ワークフローの YAML から出して、テストできるようにした。
//
// CLI(ワークフローの環境変数で受け取る):
//   EVENT_NAME   push / workflow_dispatch
//   TARGETS      workflow_dispatch の入力(all / root / yoru / sakuhin / yume / gohan / ie / kaden / osake / eiga / tabi)
//   BASE_SHA     push のとき、前回うまく適用できた時点のコミット(無ければ空 → すべて対象)
//   HEAD_SHA     今のコミット
//   SAKUHIN_DB_DEPLOY_ENABLED / YUME_DB_DEPLOY_ENABLED / GOHAN_DB_DEPLOY_ENABLED / IE_DB_DEPLOY_ENABLED / KADEN_DB_DEPLOY_ENABLED  リポジトリ変数("true" のときだけ流す)
// 出力: GITHUB_OUTPUT に `targets=<空白区切りの id>`、GITHUB_STEP_SUMMARY に計画。
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** 適用する順(この順序が仕様)。file は、その target を流すきっかけになる変更のパスでもある。 */
export const TARGETS = [
  { id: "root", name: "共通表の正(あさノート)", file: "supabase/schema.sql", enableVar: null },
  { id: "yoru", name: "よるノート", file: "apps/yoru/supabase/schema.sql", enableVar: null },
  { id: "sakuhin", name: "かざるノート", file: "apps/sakuhin/supabase/schema.sql", enableVar: "SAKUHIN_DB_DEPLOY_ENABLED" },
  { id: "yume", name: "ゆめノート", file: "apps/yume/supabase/schema.sql", enableVar: "YUME_DB_DEPLOY_ENABLED" },
  { id: "gohan", name: "ごはんノート", file: "apps/gohan/supabase/schema.sql", enableVar: "GOHAN_DB_DEPLOY_ENABLED" },
  { id: "ie", name: "いえノート", file: "apps/ie/supabase/schema.sql", enableVar: "IE_DB_DEPLOY_ENABLED" },
  { id: "kaden", name: "かでんノート", file: "apps/kaden/supabase/schema.sql", enableVar: "KADEN_DB_DEPLOY_ENABLED" },
  { id: "osake", name: "お酒ノート", file: "apps/osake/supabase/schema.sql", enableVar: "OSAKE_DB_DEPLOY_ENABLED" },
  { id: "eiga", name: "えいがノート", file: "apps/eiga/supabase/schema.sql", enableVar: "EIGA_DB_DEPLOY_ENABLED" },
  { id: "tabi", name: "たびノート", file: "apps/tabi/supabase/schema.sql", enableVar: "TABI_DB_DEPLOY_ENABLED" },
];

/**
 * @param {{ event: string, requested?: string, changedFiles: string[] | null, env?: Record<string, string | undefined> }} input
 *   changedFiles: push のときの変更ファイル。null は「分からない」(すべて対象にする。schema は何度流しても同じ結果になるため安全側)。
 * @returns {{ apply: string[], skipped: { id: string, reason: string }[], reason: string }}
 */
export function planDeploy({ event, requested = "all", changedFiles, env = {} }) {
  let selected;
  let reason;
  if (event === "workflow_dispatch") {
    if (requested !== "all" && !TARGETS.some((t) => t.id === requested)) throw new Error(`知らない対象です: ${requested}`);
    selected = TARGETS.filter((t) => requested === "all" || t.id === requested);
    reason = `手動実行(対象: ${requested})`;
  } else if (changedFiles === null) {
    selected = TARGETS;
    reason = "前回の適用との差分が分からないため、すべてを対象にした(schema は何度流しても同じ結果になる)";
  } else {
    const changed = new Set(changedFiles);
    selected = TARGETS.filter((t) => changed.has(t.file));
    reason = "前回の適用から変更があった schema";
  }
  const apply = [];
  const skipped = [];
  for (const t of selected) {
    if (t.enableVar && env[t.enableVar] !== "true") {
      skipped.push({ id: t.id, reason: `${t.name}の本番DBへの適用は未稼働です(リポジトリ変数 ${t.enableVar} が true ではない)` });
    } else {
      apply.push(t.id);
    }
  }
  return { apply, skipped, reason };
}

function changedFilesSince(base, head) {
  if (!base) return null;
  try {
    const out = execFileSync("git", ["diff", "--name-only", base, head], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    return out.split("\n").filter(Boolean);
  } catch {
    return null; // base が取れない(履歴に無い)など
  }
}

function main() {
  const event = process.env.EVENT_NAME ?? "";
  const head = process.env.HEAD_SHA || "HEAD";
  const changedFiles = event === "push" ? changedFilesSince(process.env.BASE_SHA, head) : null;
  const plan = planDeploy({ event, requested: process.env.TARGETS || "all", changedFiles, env: process.env });

  const lines = [`### 本番DBへの適用の計画`, `- きっかけ: ${plan.reason}`, `- 適用する(この順): ${plan.apply.length ? plan.apply.join(" → ") : "なし"}`];
  for (const s of plan.skipped) {
    console.log(`::warning::${s.reason}。公開の準備ができたら有効にして、このワークフローを手動で実行してください。`);
    lines.push(`- ⚠️ 未実行(${s.id}): ${s.reason}`);
  }
  const summary = lines.join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `targets=${plan.apply.join(" ")}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
