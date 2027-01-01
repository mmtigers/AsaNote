import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APPS, findDestructiveStatements, findUnsafeStatements, REVIEWED_DESTRUCTIVE, splitStatements } from "../../../../scripts/db/check-schema-safety.mjs";

// scripts/db/check-schema-safety.mjs(#366)。アプリごとに1つずつ持っていた検査を1つにまとめたので、
// 3アプリ分の実際の schema.sql と、どのアプリでも同じ「違反/許可」の例をここで確かめる。
const ROOT = resolve(import.meta.dirname, "../../../../");

type Config = (typeof APPS)[keyof typeof APPS] & { bucket?: string };
const apps = Object.entries(APPS) as [string, Config][];

describe("splitStatements", () => {
  it("コメントを無視し、関数本体の ; では分けない", () => {
    const stmts = splitStatements(`
      -- drop table groups;
      create or replace function yume_x() returns trigger as $$
      begin raise exception 'x'; return new; end; $$ language plpgsql;
      /* drop table children; */
      create table if not exists yume_a (id int);`);
    expect(stmts).toHaveLength(2);
    expect(stmts[0]).toContain("raise exception 'x'; return new;");
  });
});

describe.each(apps)("%s の schema.sql", (app, config) => {
  const { prefix, bucket } = config;

  it("実際の schema.sql は、自分のもの以外に触れていない", () => {
    const sql = readFileSync(resolve(ROOT, `apps/${app}/supabase/schema.sql`), "utf-8");
    expect(findUnsafeStatements(sql, config)).toEqual([]);
  });

  it.each([
    ["共通表の削除", "drop table groups;"],
    ["共通表の削除(cascade)", "drop table if exists public.children cascade;"],
    ["共通表の変更", "alter table children add column x int;"],
    ["共通表のポリシーの削除", 'drop policy if exists "children are readable" on children;'],
    ["共通表のポリシーの追加", 'create policy "x" on group_members for select using (true);'],
    ["あさノートの表の変更", "alter table records disable row level security;"],
    ["共通表のインデックス", "create index if not exists idx_x on children(name);"],
    ["共通表の別のトリガー", "drop trigger if exists t on group_members;"],
    ["共通表の別の名前のトリガー", `create trigger ${prefix}_other before delete on groups for each row execute function ${prefix}_x();`],
    ["自分の接頭辞でない関数", "create or replace function create_group() returns void as $$ select 1; $$ language sql;"],
    ["データの削除", `delete from ${prefix}_records;`],
    ["共通表のデータの更新", "update children set name = 'x';"],
    ["truncate", `truncate ${prefix}_records;`],
    ["DO ブロック(中身を検査できない)", "do $$ begin execute 'drop table groups'; end $$;"],
    ["共通表への権限の付与", "grant all on groups to authenticated;"],
    ["共通表の権限の取り消し", "revoke update on children from authenticated;"],
    ["共通表の列の権限", "grant update (name) on children to authenticated;"],
    ["自分の表でも、全権限の付与", `grant all on ${prefix}_records to anon;`],
    ["自分の接頭辞でない関数の実行権限", "grant execute on function create_group() to authenticated;"],
    ["他のバケット", "insert into storage.buckets (id, name) values ('avatars', 'avatars');"],
    ["他のポリシー名の Storage ポリシー", 'create policy "avatars are public" on storage.objects for select using (true);'],
    ["接頭辞が前方一致するだけの別の名前の Storage ポリシー", `create policy "${prefix}x photos" on storage.objects for select using (true);`],
  ])("違反として検出する: %s", (_name, sql) => {
    expect(findUnsafeStatements(sql, config)).toHaveLength(1);
  });

  it.each(apps.filter(([a]) => a !== app))("ほかのアプリ(%s)の表・バケット・ポリシーは違反", (_other, otherConfig) => {
    const o = otherConfig.prefix;
    expect(findUnsafeStatements(`alter table ${o}_x disable row level security;`, config)).toHaveLength(1);
    // 写真を持たないアプリ(いえノート)は bucket が無い。ほかのアプリのバケットとして適当な名前を使う。
    const otherBucket = otherConfig.bucket ?? `${o}-photos`;
    expect(findUnsafeStatements(`insert into storage.buckets (id, name) values ('${otherBucket}', '${otherBucket}');`, config)).toHaveLength(1);
    expect(findUnsafeStatements(`create policy "${o} photos are readable" on storage.objects for select using (true);`, config)).toHaveLength(1);
  });

  it.each([
    ["表の作成", `create table if not exists ${prefix}_x (id uuid primary key references children(id));`],
    ["自分の表のRLS", `alter table ${prefix}_x enable row level security;`],
    ["自分の表のポリシー", `drop policy if exists "${prefix}_x are readable" on public.${prefix}_x;`],
    ["Storage の写真ポリシー", `create policy "${prefix} photos are deletable" on storage.objects for delete using (true);`],
    // 写真を持たないアプリ(いえノート)は bucket が無く、バケットの作成は許可しない(下の「ie は storage.buckets を作れない」)。
    ...(bucket ? [["写真バケット", `insert into storage.buckets (id, name, public) values ('${bucket}', '${bucket}', false) on conflict do nothing;`]] : []),
    ["共通表を参照するポリシー本文", `create policy "${prefix}_x ok" on ${prefix}_x for select using (exists (select 1 from group_members));`],
    ["自分の表の更新の権限の取り消し", `revoke update on ${prefix}_x from anon, authenticated;`],
    ["自分の表の列の権限", `grant update (title, memo) on ${prefix}_x to authenticated;`],
    ["自分の関数の権限", `revoke all on function ${prefix}_x(uuid) from public;`],
    ["自分の関数の実行権限", `grant execute on function ${prefix}_x(uuid) to authenticated;`],
  ])("許可する: %s", (_name, sql) => {
    expect(findUnsafeStatements(sql, config)).toEqual([]);
  });

  it.each([
    ["名前の途中に接頭辞を含むだけの関数", `create or replace function x${prefix}x() returns void as $$ select 1; $$ language sql;`],
    ["接頭辞の後に _ が無い関数", `create or replace function ${prefix}x() returns void as $$ select 1; $$ language sql;`],
    ["名前の途中に接頭辞を含むだけの関数の権限の取り消し", `revoke all on function x${prefix}x(uuid) from public;`],
    ["名前の途中に接頭辞を含むだけの関数の実行権限", `grant execute on function x${prefix}x(uuid) to authenticated;`],
  ])("関数は <prefix>_ で始まるものだけ: 違反として検出する: %s", (_name, sql) => {
    // 以前は、名前に接頭辞を「含む」かで判定し、共通表の関数を上書きする文も通った(#494)。
    expect(findUnsafeStatements(sql, config)).toHaveLength(1);
  });

  it.runIf(!bucket)("写真を持たないアプリは、バケットを作れない", () => {
    expect(findUnsafeStatements(`insert into storage.buckets (id, name, public) values ('${prefix}-photos', '${prefix}-photos', false);`, config)).toHaveLength(1);
  });

  const trigger = "trigger" in config ? config.trigger : undefined;
  if (trigger) {
    const other = trigger.table === "children" ? "group_members" : "children";
    it("共通表の上に置けるトリガーは、決まった名前・決まった表の1つだけ", () => {
      const fn = `${prefix}_x`;
      expect(findUnsafeStatements(`create trigger ${trigger.name} before delete on ${trigger.table} for each row execute function ${fn}();`, config)).toEqual([]);
      expect(findUnsafeStatements(`drop trigger if exists ${trigger.name} on ${trigger.table};`, config)).toEqual([]);
      expect(findUnsafeStatements(`create trigger ${prefix}_other before delete on ${trigger.table} for each row execute function ${fn}();`, config)).toHaveLength(1);
      expect(findUnsafeStatements(`create trigger ${trigger.name} before delete on ${other} for each row execute function ${fn}();`, config)).toHaveLength(1);
    });
  } else {
    it("共通表の上に置けるトリガーは無い", () => {
      expect(findUnsafeStatements("create trigger t before delete on children for each row execute function f();", config)).toHaveLength(1);
    });
  }
});

describe("本番のデータを失う文の検査", () => {
  // 共通表の正(ルート)は「誰の表か」の検査を通らないが、データを失う文は同じに見る(本番へ流す前にも見る。#705)。おやノートは別の DB だが同じ決まりにする。
  const files = ["supabase/schema.sql", "apps/oya/supabase/schema.sql", ...apps.map(([app]) => `apps/${app}/supabase/schema.sql`)];
  const read = (file: string) => readFileSync(resolve(ROOT, file), "utf-8");

  it.each(files)("%s に、確認していない削除・改名・型の変更・値の書き換えが無い", (file) => {
    expect(findDestructiveStatements(read(file))).toEqual([]);
  });

  it("確認済みの一覧には、いまの schema.sql にある文だけを残す", () => {
    const all = files.flatMap((file) => splitStatements(read(file)));
    for (const stmt of REVIEWED_DESTRUCTIVE) expect(all).toContain(stmt);
  });

  it.each([
    "drop table if exists yume_items;",
    "drop table groups cascade;",
    "truncate yume_items;",
    "delete from children where name = '';",
    "alter table yume_items drop column title;",
    "alter table yume_items drop title;",
    "alter table yume_items add column x int, drop column if exists title;",
    "alter table yume_items rename column title to name;",
    "alter table yume_items rename to yume_old;",
    "alter table yume_items alter column title type int using 0;",
    "alter table yume_items alter title set data type int;",
    "do $$ begin delete from yume_items; end $$;",
    "update yume_items set title = '';",
    "update only public.yume_items as i set title = '';",
    "do $$ begin update yume_items set title = ''; end $$;",
    "do $$ begin execute v_sql; end $$;",
    "do $$ begin execute format(v_template, v_table); end $$;",
    "do $$ begin execute format('alter table %I drop column title', v_table); end $$;",
  ])("見つける: %s", (sql) => {
    expect(findDestructiveStatements(sql)).toHaveLength(1);
  });

  it.each([
    "alter table yume_items add column if not exists x int;",
    "alter table yume_items drop constraint if exists c;",
    "alter table yume_items alter column title drop not null;",
    "alter table yume_items alter column title drop default;",
    "drop policy if exists \"yume\" on yume_items;",
    "drop function if exists f();",
    "drop trigger if exists t on yume_items;",
    "create policy \"yume\" on yume_items for delete using (true);",
    "create or replace function f() returns void language sql as $$ delete from yume_items; $$;",
    "-- drop table groups;",
    "insert into storage.buckets (id) values ('x') on conflict (id) do update set public = false;",
    "create policy \"yume\" on yume_items for update using (true);",
    "do $$ begin execute format('revoke all on table yume_items from %I', v_role); end $$;",
    "do $$ begin execute 'revoke all on table yume_items from anon'; end $$;",
    "create or replace function f() returns void language plpgsql as $$ begin update yume_items set title = ''; end $$;",
  ])("見つけない: %s", (sql) => {
    expect(findDestructiveStatements(sql)).toEqual([]);
  });
});

describe("接頭辞が短いアプリ(ie)と共通表の関数(#494)", () => {
  // "client_errors_enforce_cap" は "cl(ie)nt" を含む。共通表の関数(ルートの supabase/schema.sql)を、アプリの schema から置き換えさせない。
  const ie = APPS.ie;

  it("ie の schema から client_errors_enforce_cap を作る文を拒否する", () => {
    const sql = "create or replace function client_errors_enforce_cap() returns trigger language plpgsql as $$ begin return new; end; $$;";
    expect(findUnsafeStatements(sql, ie)).toHaveLength(1);
    expect(findUnsafeStatements(sql.replace("function ", "function public."), ie)).toHaveLength(1);
  });

  it("ie の schema から client_errors_enforce_cap の権限を変える文を拒否する", () => {
    expect(findUnsafeStatements("revoke all on function client_errors_enforce_cap() from public, anon, authenticated;", ie)).toHaveLength(1);
    expect(findUnsafeStatements("grant execute on function client_errors_enforce_cap() to authenticated;", ie)).toHaveLength(1);
  });

  it("この関数は、実際に共通表の正(ルートの supabase/schema.sql)にある(テストの前提)", () => {
    expect(readFileSync(resolve(ROOT, "supabase/schema.sql"), "utf-8")).toMatch(/create or replace function (?:public\.)?client_errors_enforce_cap\(/i);
  });
});

describe("接頭辞で始まらない関数の例外(APPS の functions)", () => {
  it("例外は、そのアプリの設定に名前を書いたものだけ", () => {
    const sql = "create or replace function enforce_evening_photo_limit() returns trigger language plpgsql as $$ begin return new; end; $$;";
    expect(findUnsafeStatements(sql, APPS.yoru)).toEqual([]);
    for (const [app, config] of apps.filter(([a]) => a !== "yoru")) {
      expect(findUnsafeStatements(sql, config), app).toHaveLength(1);
    }
  });

  it("例外の関数名は、共通表の正(ルートの supabase/schema.sql)の関数と重ならない", () => {
    const root = readFileSync(resolve(ROOT, "supabase/schema.sql"), "utf-8");
    for (const [app, config] of apps) {
      for (const fn of ("functions" in config ? config.functions : undefined) ?? []) {
        expect(root, `${app}: ${fn}`).not.toMatch(new RegExp(`function (?:public\\.)?${fn}\\(`, "i"));
      }
    }
  });
});
