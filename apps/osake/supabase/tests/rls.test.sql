-- お酒ノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-osake.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
--
-- 前提: ルートの supabase/ci/supabase-stub.sql → ルートの supabase/schema.sql(共通表の正)→ supabase/schema.sql を適用済みの DB。
-- 全体を1つのトランザクションで実行し、最後に rollback する(DB に何も残さない)。
-- 利用者の切り替えは、PostgREST と同じく「JWT の sub を設定して authenticated ロールになる」ことで再現する
-- (下の :as_xxx)。失敗すると FAIL: ... の例外で止まる(psql -v ON_ERROR_STOP=1 で実行すること)。
--
-- 登場人物
--   家族A: ママ(mom)/ おばあちゃん(gma)/ パパ(dad)。この順に家族に入った
--   ひとり(solo): グループに属さない
--   家族B: 別の家族の人(outsider)。ひとりだけの家族
--   未ログイン(anon)

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- テスト用の補助(トランザクションごと消える)
-- ---------------------------------------------------------------------
create schema osake_t;
grant usage on schema osake_t to anon, authenticated;

create function osake_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function osake_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function osake_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function osake_t.raises(label text, sql text, pattern text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm ~ pattern then
      raise notice 'ok: % (%)', label, sqlerrm;
      return;
    end if;
    raise exception 'FAIL: % (unexpected error: %)', label, sqlerrm;
  end;
  raise exception 'FAIL: % (no error)', label;
end $$;

-- 書き込みが拒否されること(RLS で0件になる、またはエラーになる)。
create function osake_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := osake_t.count(sql);
  exception when others then
    raise notice 'ok: % (%)', label, sqlerrm;
    return;
  end;
  if n <> 0 then
    raise exception 'FAIL: % (expected denied, but % rows affected)', label, n;
  end if;
  raise notice 'ok: % (0 rows)', label;
end $$;

\set mom      '''11111111-1111-1111-1111-111111111111'''
\set dad      '''22222222-2222-2222-2222-222222222222'''
\set solo     '''33333333-3333-3333-3333-333333333333'''
\set outsider '''44444444-4444-4444-4444-444444444444'''
\set gma      '''55555555-5555-5555-5555-555555555555'''


insert into auth.users (id, email) values
  (:mom, 'mom@example.com'), (:dad, 'dad@example.com'), (:solo, 'solo@example.com'),
  (:outsider, 'outsider@example.com'), (:gma, 'gma@example.com');

-- 家族(グループ)は、あさノートなどの画面で作られている前提で、直接用意する。
-- 家族を抜けたときの移し先(最も早く参加した人)を確かめるため、参加した日時をずらす。
insert into groups (id, name, created_by) values
  ('cccccccc-0000-0000-0000-00000000000a', '家族A', :mom), ('cccccccc-0000-0000-0000-00000000000b', '家族B', :outsider);
insert into group_members (group_id, user_id, joined_at) values
  ('cccccccc-0000-0000-0000-00000000000a', :mom, '2025-01-01 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000a', :gma, '2025-01-02 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000a', :dad, '2025-01-03 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000b', :outsider, '2025-01-01 09:00+09');

\set as_anon     'reset role; select set_config(''request.jwt.claim.sub'', '''', true); set local role anon;'
\set as_mom      'reset role; select set_config(''request.jwt.claim.sub'', ' :mom ', true); set local role authenticated;'
\set as_dad      'reset role; select set_config(''request.jwt.claim.sub'', ' :dad ', true); set local role authenticated;'
\set as_gma      'reset role; select set_config(''request.jwt.claim.sub'', ' :gma ', true); set local role authenticated;'
\set as_solo     'reset role; select set_config(''request.jwt.claim.sub'', ' :solo ', true); set local role authenticated;'
\set as_outsider 'reset role; select set_config(''request.jwt.claim.sub'', ' :outsider ', true); set local role authenticated;'
\set as_postgres 'reset role; select set_config(''request.jwt.claim.sub'', '''', true);'


\set QUIET 0
\pset tuples_only on
\pset format unaligned
\o /dev/null

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名)
-- =====================================================================
:as_mom
select osake_t.eq('ママは、自分の呼び名を保存できる', osake_t.count($$insert into osake_user_settings (display_name) values ('ママ') returning 1$$), 1::bigint);
select osake_t.raises('ほかの人の設定は作れない', format($$insert into osake_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
select osake_t.raises('呼び名は20文字まで', $$update osake_user_settings set display_name = repeat('あ', 21)$$, 'display_name_check');
:as_dad
select osake_t.eq('パパは、同じ家族のママの呼び名を読める', (select display_name from osake_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ');
select osake_t.denied('パパは、ママの呼び名を直せない', $$update osake_user_settings set display_name = 'x' returning 1$$);
:as_outsider
select osake_t.eq('別の家族の人から、家族Aの呼び名は見えない', osake_t.count('select * from osake_user_settings'), 0::bigint);
:as_anon
select osake_t.denied('未ログインは、呼び名を読めない', 'select 1 from osake_user_settings');

-- =====================================================================
-- 2. 見られる範囲の判定(osake_can_see_owner)
-- =====================================================================
:as_mom
select osake_t.eq('自分は見える', osake_can_see_owner('11111111-1111-1111-1111-111111111111'), true);
select osake_t.eq('同じ家族は見える', osake_can_see_owner('22222222-2222-2222-2222-222222222222'), true);
select osake_t.eq('別の家族は見えない', osake_can_see_owner('44444444-4444-4444-4444-444444444444'), false);
select osake_t.eq('ひとりの人も、グループが違えば見えない', osake_can_see_owner('33333333-3333-3333-3333-333333333333'), false);
:as_anon
select osake_t.raises('未ログインは、判定の関数を呼べない', $$select osake_can_see_owner('11111111-1111-1111-1111-111111111111')$$, 'permission denied');

-- =====================================================================
-- 3. 退会
-- =====================================================================
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select osake_t.eq('退会した人の呼び名は消える', (select count(*) from osake_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);

\o
\echo 'osake RLS tests: all passed'
rollback;
