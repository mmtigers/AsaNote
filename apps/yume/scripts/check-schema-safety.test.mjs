import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findUnsafeStatements, splitStatements } from "./check-schema-safety.mjs";

describe("実際の supabase/schema.sql", () => {
  it("yume_* 以外に触れていない(家族を抜けたときのトリガーを除く)", () => {
    const sql = readFileSync(path.resolve(process.cwd(), "supabase/schema.sql"), "utf-8");
    expect(findUnsafeStatements(sql)).toEqual([]);
  });
});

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

describe("findUnsafeStatements", () => {
  it.each([
    ["共通表の削除", "drop table groups;"],
    ["共通表の削除(cascade)", "drop table if exists public.children cascade;"],
    ["共通表の変更", "alter table group_members add column x int;"],
    ["共通表のポリシーの削除", 'drop policy if exists "children are readable" on children;'],
    ["共通表のポリシーの追加", 'create policy "x" on group_members for select using (true);'],
    ["あさノートの表の変更", "alter table records disable row level security;"],
    ["さくひんノートの表の変更", "alter table sakuhin_works disable row level security;"],
    ["共通表のインデックス", "create index if not exists idx_x on children(name);"],
    ["共通表の別のトリガー", "drop trigger if exists trg_transfer_children_on_group_leave on group_members;"],
    ["group_members の上の、決まった名前以外のトリガー", "create trigger yume_other before delete on group_members for each row execute function yume_x();"],
    ["決まった名前でも group_members 以外の共通表のトリガー", "create trigger yume_transfer_items_on_group_leave before delete on children for each row execute function yume_x();"],
    ["yume でない関数", "create or replace function transfer_children_on_group_leave() returns trigger as $$ select 1; $$ language sql;"],
    ["データの削除", "delete from yume_items;"],
    ["共通表のデータの更新", "update children set name = 'x';"],
    ["truncate", "truncate yume_items;"],
    ["DO ブロック(中身を検査できない)", "do $$ begin execute 'drop table groups'; end $$;"],
    ["共通表への権限の付与", "grant all on groups to authenticated;"],
    ["共通表の権限の取り消し", "revoke update on children from authenticated;"],
    ["共通表の列の権限", "grant update (name) on children to authenticated;"],
    ["自分の表でも、全権限の付与", "grant all on yume_items to anon;"],
    ["yume でない関数の実行権限", "grant execute on function create_group() to authenticated;"],
    ["他のバケット", "insert into storage.buckets (id, name) values ('sakuhin-works', 'sakuhin-works');"],
    ["他のポリシー名の Storage ポリシー", 'create policy "sakuhin works photos are readable" on storage.objects for select using (true);'],
  ])("違反として検出する: %s", (_name, sql) => {
    expect(findUnsafeStatements(sql)).toHaveLength(1);
  });

  it.each([
    ["表の作成", "create table if not exists yume_x (id uuid primary key references children(id));"],
    ["自分の表のRLS", "alter table yume_x enable row level security;"],
    ["自分の表のポリシー", 'drop policy if exists "yume_x are readable" on public.yume_x;'],
    ["Storage の写真ポリシー", 'create policy "yume photos are deletable" on storage.objects for delete using (true);'],
    ["写真バケット", "insert into storage.buckets (id, name, public) values ('yume-photos', 'yume-photos', false) on conflict do nothing;"],
    ["共通表を参照するポリシー本文", 'create policy "yume_x ok" on yume_x for select using (exists (select 1 from group_members));'],
    ["家族を抜けたときのトリガー", "create trigger yume_transfer_items_on_group_leave before delete on group_members for each row execute function yume_transfer_items_on_group_leave();"],
    ["家族を抜けたときのトリガーの作り直し", "drop trigger if exists yume_transfer_items_on_group_leave on group_members;"],
    ["自分の表の更新の権限の取り消し", "revoke update on yume_items from anon, authenticated;"],
    ["自分の表の列の権限", "grant update (title, memo) on yume_items to authenticated;"],
    ["自分の関数の権限", "revoke all on function yume_x(uuid) from public;"],
    ["自分の関数の実行権限", "grant execute on function yume_x(uuid) to authenticated;"],
  ])("許可する: %s", (_name, sql) => {
    expect(findUnsafeStatements(sql)).toEqual([]);
  });
});
