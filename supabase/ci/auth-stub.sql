-- supabase gen types typescript による型生成のためだけのスタブ。
--
-- schema.sqlはauth.users / auth.uid() / authenticated/anonロールといった、実際の
-- Supabaseプロジェクトが提供するオブジェクトに依存している。ローカル/CIの
-- 素のPostgresにはこれらが存在しないため、型生成(テーブルの列定義さえ読めれば
-- よく、認可ロジックの検証はしない)に必要な最小限だけをここで用意する。
-- 実際のマイグレーションや本番スキーマには含めない。
create extension if not exists pgcrypto;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select null::uuid $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
  -- RLSポリシー(client_errors など)が `to anon` を使う。素のPostgresには無いので用意する。
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon;
  end if;
end
$$;

-- 子どもの顔写真のバケット(child-avatars)とそのポリシーが storage.objects / storage.buckets を参照するため、
-- 型生成用に空の表だけ用意する(よるノートの auth-stub.sql と同じ)。
create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text,
  name text
);

create or replace function storage.foldername(name text) returns text[]
  language sql immutable
  as $$ select string_to_array(name, '/') $$;
