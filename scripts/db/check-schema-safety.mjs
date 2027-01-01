#!/usr/bin/env node
// アプリ固有の supabase/schema.sql が、そのアプリのもの(<prefix>_*)以外に触れていないかを検査する(#366)。
// よるノート(evening)・かざるノート(sakuhin)・ゆめノート(yume)で別々に持っていた同じ検査を、ここへ1つにまとめた。
//
// 共有モードでは同じ本番DBへ複数アプリのスキーマを自動適用するため、あるアプリの schema.sql が
// 共通表(groups / group_members / group_invites / children)やほかのアプリの表へ
// DROP / ALTER / ポリシー追加をすると、ほかのアプリを壊す。人の注意に頼らず CI と、DB へ流す前に止める。
//
// 方針は許可リスト: 対象が <prefix>_ で始まる表・関数に限り許可し、それ以外の
// 文(未知の文を含む)はすべて違反として報告する。許可すべき文が増えたらここへ明示的に足すこと。
// 例外(共通表の上に置くトリガー・接頭辞で始まらない古い名前の関数)は、下の APPS に名前を明示する。
// 関数も、以前は名前に接頭辞を「含む」かで判定していて、接頭辞が短いアプリ(ie)では共通表の関数
// (client_errors_enforce_cap。"cl(ie)nt")を置き換える文も通っていた(#494)。
//
//   node scripts/db/check-schema-safety.mjs <app> [schema.sql のパス]      (app: yoru | sakuhin | yume | gohan | ie | kaden | osake | eiga | tabi)
//   node scripts/db/check-schema-safety.mjs root      (共通表の正。データを失う文だけを見る)
//   新しいアプリは APPS に足す(docs/NEW_APP.md)。

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// app: CLI で指す名前。prefix: 表・関数の接頭辞。bucket: Storage の写真バケット。
// trigger: 共通表の上に置いてよいトリガー(無ければ省略)。
// functions: <prefix>_ で始まらないが、作成・権限の変更を許す関数の名前(無ければ省略。共通表の正の関数と重ねない)。
export const APPS = {
  yoru: {
    label: "よるノート",
    prefix: "evening",
    bucket: "evening-photos",
    // evening_photos の枚数の上限のトリガー関数。接頭辞の決まりより前からある名前で、本番 DB へ適用する schema にこの名前で入っているので、
    // 名前を変えずに例外として許す(変えると、本番 DB に古い名前の関数が残る)。
    functions: ["enforce_evening_photo_limit"],
    docs: "apps/yoru/docs/SPEC.md",
  },
  sakuhin: {
    label: "かざるノート",
    prefix: "sakuhin",
    bucket: "sakuhin-works",
    // 作品がある子どもの削除を止めるトリガー(§11 D11)。
    trigger: { name: "sakuhin_keep_child_with_works", table: "children" },
    docs: "apps/sakuhin/docs/SPEC.md",
  },
  yume: {
    label: "ゆめノート",
    prefix: "yume",
    bucket: "yume-photos",
    // 家族を抜けたときにゆめを残るメンバーへ移すトリガー(§9.2・§11 Y7、ADR 0001)。
    trigger: { name: "yume_transfer_items_on_group_leave", table: "group_members" },
    docs: "apps/yume/docs/SPEC.md",
  },
  gohan: {
    label: "ごはんノート",
    prefix: "gohan",
    bucket: "gohan-photos",
    // 家族を抜けたときにレシピを残るメンバーへ移すトリガー(apps/gohan/docs/SPEC.md §2)。
    trigger: { name: "gohan_transfer_recipes_on_group_leave", table: "group_members" },
    docs: "apps/gohan/docs/SPEC.md",
  },
  ie: {
    label: "いえノート",
    prefix: "ie",
    // 写真は持たないので bucket は無い(storage.buckets への書き込みは、すべて違反になる)。
    // 家族を抜けたときに項目を残るメンバーへ移すトリガー(apps/ie/docs/SPEC.md §2)。
    trigger: { name: "ie_transfer_items_on_group_leave", table: "group_members" },
    docs: "apps/ie/docs/SPEC.md",
  },
  kaden: {
    label: "かでんノート",
    prefix: "kaden",
    bucket: "kaden-photos",
    // 家族を抜けたときに家を残るメンバーへ移すトリガー(apps/kaden/docs/SPEC.md §9.3)。
    trigger: { name: "kaden_transfer_homes_on_group_leave", table: "group_members" },
    docs: "apps/kaden/docs/SPEC.md",
  },
  osake: {
    label: "お酒ノート",
    prefix: "osake",
    bucket: "osake-labels",
    // 共通表の上に置くトリガーも、いまは無い。
    docs: "apps/osake/docs/SPEC.md",
  },
  eiga: {
    label: "えいがノート",
    prefix: "eiga",
    // 写真は持たないので bucket は無い。共通表の上に置くトリガーも無い。
    docs: "apps/eiga/docs/SPEC.md",
  },
  tabi: {
    label: "たびノート",
    prefix: "tabi",
    bucket: "tabi-photos",
    // 共通表の上に置くトリガーも、いまは無い。
    docs: "apps/tabi/docs/SPEC.md",
  },
};

// コメントを除き、$$ ... $$ の中身(関数本体の ; )を潰したうえで、文ごとに分ける。
export function splitStatements(sql) {
  const noComments = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  const masked = noComments.replace(/\$\$[\s\S]*?\$\$/g, (m) => m.replace(/;/g, "\u0000"));
  return masked
    .split(";")
    .map((s) => s.replace(/\u0000/g, ";").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const NAME = String.raw`(?:public\.)?"?([a-z0-9_.]+)"?`;
const ROLES = String.raw`(?:anon|authenticated|public)(?:\s*,\s*(?:anon|authenticated|public))*`;

function buildRules({ prefix, bucket, trigger, functions = [] }) {
  const own = (name) => name.startsWith(`${prefix}_`) || name.startsWith(`public.${prefix}_`);
  const ownFunction = (name) => own(name) || functions.includes(name.replace(/^public\./, ""));
  const onAllowedTrigger = (name, table) =>
    trigger !== undefined &&
    name === trigger.name &&
    new RegExp(`^(public\\.)?${trigger.table}$`).test(table);
  const policyName = new RegExp(`^${prefix}(?![a-z0-9])`, "i");

  return [
    { re: /^create extension\b/i, ok: () => true },
    { re: new RegExp(`^create table (?:if not exists )?${NAME}`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^alter table (?:if exists )?(?:only )?${NAME}`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^update (?:only )?${NAME} set\\b`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^create (?:unique )?index (?:if not exists )?\\S+ on ${NAME}`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^create (?:or replace )?function ${NAME}`, "i"), ok: (m) => ownFunction(m[1]) },
    {
      re: new RegExp(`^create (?:or replace )?trigger (\\S+) .* on ${NAME}`, "i"),
      ok: (m) => own(m[2]) || onAllowedTrigger(m[1], m[2]),
    },
    {
      re: new RegExp(`^drop trigger (?:if exists )?(\\S+) on ${NAME}`, "i"),
      ok: (m) => own(m[2]) || onAllowedTrigger(m[1], m[2]),
    },
    // ポリシーは自分の表、または Storage の写真バケット用(ポリシー名が接頭辞で始まるもの)だけ。
    {
      re: /^(?:create|drop) policy (?:if exists )?"([^"]+)" on ([a-z0-9_.]+)/i,
      ok: (m) => own(m[2]) || (m[2] === "storage.objects" && policyName.test(m[1])),
    },
    // 写真用バケットの登録だけ。
    { re: /^insert into storage\.buckets\b/i, ok: (_m, stmt) => stmt.includes(`'${bucket}'`) && !/\bdelete\b/i.test(stmt) },
    // 自分の表の列の権限(更新できる列を絞る)と、自分の関数の実行権限だけ。
    { re: new RegExp(`^revoke (?:update|all) on (?:table )?${NAME} from ${ROLES}$`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^grant update \\([a-z0-9_, ]+\\) on (?:table )?${NAME} to authenticated$`, "i"), ok: (m) => own(m[1]) },
    { re: new RegExp(`^revoke all on function ${NAME}\\([^)]*\\) from ${ROLES}$`, "i"), ok: (m) => ownFunction(m[1]) },
    { re: new RegExp(`^grant execute on function ${NAME}\\([^)]*\\) to authenticated$`, "i"), ok: (m) => ownFunction(m[1]) },
  ];
}

// 違反した文のリストを返す(空なら安全)。config は APPS の値(または同じ形のもの)。
export function findUnsafeStatements(sql, config) {
  const rules = buildRules(config);
  const problems = [];
  for (const stmt of splitStatements(sql)) {
    const rule = rules.find((r) => r.re.test(stmt));
    const match = rule?.re.exec(stmt);
    if (!rule || !match || !rule.ok(match, stmt)) {
      problems.push(stmt.length > 140 ? `${stmt.slice(0, 140)}…` : stmt);
    }
  }
  return problems;
}

// --- データを失う文の検査 ---
// 上の許可リストは「誰の表か」を見るだけなので、自分の表なら `alter table yume_items drop column title` も通る。
// schema.sql は main へのマージで本番 DB に自動適用され、消えた列・行は戻せない(docs/backup-restore.md)。
// そこで、表・列・行を消す文と、列の改名・型の変更は、下の一覧に理由つきで書いたもの以外を違反にする。
// 必要なときは、先にバックアップを取り、同じ PR で一覧へ足す(消してよい理由をレビューで確かめるため)。
// 関数の中の delete は、呼ばれたときに動くもの(掃除・退会など)なので対象にしない。
// 値の書き換え(関数の外の `update … set`)も、上書きした値は戻せないので、同じ一覧で確かめる(#705)。
// `do $$ … $$` の中の execute は、文の形が文字列でそのまま書いてあるもの(execute format('…', …) / execute '…')だけを通す。
// 文の形ごと変数で渡されると、何をするのか検査で読めないため。
export const REVIEWED_DESTRUCTIVE = [
  // 適用を終えた移行。何度流しても、もう何も消さない。
  "alter table sakuhin_works drop column if exists keep_original",
  // 額縁の種類を減らした移行。新しい3つの値の行には触れないので、2回目からは何も変えない。
  "update sakuhin_works set frame = case frame when 'white' then 'silver' when 'black' then 'silver' when 'color' then 'gold' else 'copper' end where frame not in ('copper', 'silver', 'gold')",
  // time 型から文字列への移行。text への変換で値は失われず、2回目からは text → text で変わらない。
  "alter table evening_records alter column t_arrive type text using t_arrive::text, alter column t_hw_start type text using t_hw_start::text, alter column t_bath type text using t_bath::text, alter column t_bed type text using t_bed::text",
];

const DESTRUCTIVE = [
  /\bdrop (?:table|schema|materialized view|type|owned)\b/i,
  /\btruncate\b/i,
  /\bdelete from\b/i,
  /\balter table\b.*\bdrop (?!constraint\b|default\b|not null\b|identity\b|expression\b)/i,
  /\balter table\b.*\brename\b/i,
  /\balter table\b.*\balter (?:column )?\S+ (?:set data )?type\b/i,
  // `on conflict … do update set`(足す文の一部)は対象にしない。
  /\bupdate (?:only )?(?!set\b)\S+ (?:(?:as )?(?!set\b)\S+ )?set\b/i,
  /^do\b.*(?<!grant |revoke )\bexecute (?!format ?\( ?'|')/i,
];

// データを失いうる文のうち、REVIEWED_DESTRUCTIVE に無いものを返す(空なら安全)。
export function findDestructiveStatements(sql, reviewed = REVIEWED_DESTRUCTIVE) {
  return splitStatements(sql).filter((stmt) => {
    if (/^(?:create|comment|grant|revoke)\b/i.test(stmt)) return false;
    return DESTRUCTIVE.some((re) => re.test(stmt)) && !reviewed.includes(stmt);
  });
}

// 共通表の正(ルートの schema.sql)。ほかのアプリの表に触れるかは見ず(自分が正なので)、データを失う文だけを見る。
const ROOT_ID = "root";

async function main() {
  const [app, schemaPath = "supabase/schema.sql"] = process.argv.slice(2);
  const config = APPS[app];
  if (!config && app !== ROOT_ID) {
    console.error(`使い方: node scripts/db/check-schema-safety.mjs <${[ROOT_ID, ...Object.keys(APPS)].join(" | ")}> [schema.sql のパス]`);
    process.exit(2);
  }
  const sql = await readFile(schemaPath, "utf-8");
  const destructive = findDestructiveStatements(sql);
  if (destructive.length > 0) {
    console.error(`${schemaPath} に、本番DBのデータを失いうる文(表・列・行の削除、改名、型の変更、値の書き換え、中身の読めない execute)があります:`);
    for (const p of destructive) console.error(`  - ${p}`);
    console.error("必要な変更なら、バックアップを取ったうえで(docs/backup-restore.md)、scripts/db/check-schema-safety.mjs の REVIEWED_DESTRUCTIVE に理由を書いて足してください。");
    process.exit(1);
  }
  if (!config) {
    console.log(`${schemaPath}: 確認していない、データを失いうる文はありません。`);
    return;
  }
  const problems = findUnsafeStatements(sql, config);
  if (problems.length === 0) {
    console.log(`${schemaPath}: ${config.label}固有のもの(${config.prefix}_*)以外には触れていません。`);
    return;
  }
  console.error(`${schemaPath} に、${config.prefix}_* 以外へ触れる(または許可リストに無い)文があります:`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error(`共通表(ほかのノートと共有)を壊さないため、共通表の変更はルートの supabase/schema.sql で行ってください(${config.docs})。`);
  process.exit(1);
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
