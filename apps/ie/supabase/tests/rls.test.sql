-- いえノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-ie.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
--
-- 前提: ルートの supabase/ci/supabase-stub.sql → ルートの supabase/schema.sql(共通表の正)→ supabase/schema.sql を適用済みの DB。
-- 全体を1つのトランザクションで実行し、最後に rollback する(DB に何も残さない)。
-- 利用者の切り替えは、PostgREST と同じく「JWT の sub を設定して authenticated ロールになる」ことで再現する
-- (下の :as_xxx)。失敗すると FAIL: ... の例外で止まる(psql -v ON_ERROR_STOP=1 で実行すること)。
--
-- 登場人物
--   家族A: ママ(mom)/ おばあちゃん(gma)/ パパ(dad)。この順に家族に入った。ママが子ども「はな」を登録している
--   ひとり(solo): グループに属さない
--   家族B: 別の家族の人(outsider)。ひとりだけの家族。子ども「けん」を登録している
--   未ログイン(anon)

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- テスト用の補助(トランザクションごと消える)
-- ---------------------------------------------------------------------
create schema ie_t;
grant usage on schema ie_t to anon, authenticated;

create function ie_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function ie_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function ie_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function ie_t.raises(label text, sql text, pattern text) returns void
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
create function ie_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := ie_t.count(sql);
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
-- 関数の実行権限・search_path(共通表の正とこのアプリの schema.sql を合わせて。#495・#496)
-- =====================================================================
:as_postgres
select ie_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select ie_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');



\set I1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set I2 '''bbbbbbbb-0000-0000-0000-000000000002'''
\set I3 '''bbbbbbbb-0000-0000-0000-000000000003'''

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名)
-- =====================================================================
:as_mom
select ie_t.eq('ママは、自分の呼び名を保存できる', ie_t.count($$insert into ie_user_settings (display_name) values ('ママ') returning 1$$), 1::bigint);
select ie_t.raises('ほかの人の設定は作れない', format($$insert into ie_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
select ie_t.raises('呼び名は20文字まで', $$update ie_user_settings set display_name = repeat('あ', 21)$$, 'display_name_check');
:as_dad
select ie_t.eq('パパは、同じ家族のママの呼び名を読める', (select display_name from ie_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ');
select ie_t.denied('パパは、ママの呼び名を直せない', $$update ie_user_settings set display_name = 'x' returning 1$$);
:as_outsider
select ie_t.eq('別の家族の人から、家族Aの呼び名は見えない', ie_t.count('select * from ie_user_settings'), 0::bigint);

-- =====================================================================
-- 2. 項目
-- =====================================================================
:as_mom
select ie_t.eq('ママは、項目を足せる', ie_t.count(format($$insert into ie_items (id, title, month) values (%L, '大掃除', 12) returning 1$$, :I1)), 1::bigint);
select ie_t.raises('ほかの人の名前では足せない', format($$insert into ie_items (created_by, title, month) values (%L, 'x', 1)$$, :dad), 'row-level security');
select ie_t.raises('月は1〜12', $$insert into ie_items (title, month) values ('x', 13)$$, 'month_check');
select ie_t.raises('名前が空白だけは足せない', $$insert into ie_items (title, month) values ('  ', 1)$$, 'title_check');
select ie_t.raises('作った人は書き換えられない(列の権限)', format($$update ie_items set created_by = %L$$, :dad), 'permission denied');
:as_dad
select ie_t.eq('パパは、同じ家族のママの項目を見られる', ie_t.count('select * from ie_items'), 1::bigint);
select ie_t.eq('パパは、項目の月を直せる', ie_t.count($$update ie_items set month = 11 returning 1$$), 1::bigint);
:as_outsider
select ie_t.eq('別の家族の人から、項目は見えない', ie_t.count('select * from ie_items'), 0::bigint);
select ie_t.denied('別の家族の人は、項目を直せない', $$update ie_items set title = 'x' returning 1$$);
select ie_t.denied('別の家族の人は、項目を消せない', $$delete from ie_items returning 1$$);
:as_anon
select ie_t.eq('未ログインから、項目は見えない', ie_t.count('select * from ie_items'), 0::bigint);

-- =====================================================================
-- 3. チェックとメモ
-- =====================================================================
:as_mom
select ie_t.eq('ママは、チェックを足せる', ie_t.count(format($$insert into ie_checks (item_id, year, text, sort) values (%L, 2025, '換気扇', 0), (%L, 2025, '窓', 1) returning 1$$, :I1, :I1)), 2::bigint);
select ie_t.raises('同じ項目・年・並びは二重にできない', format($$insert into ie_checks (item_id, year, text, sort) values (%L, 2025, 'x', 0)$$, :I1), 'ie_checks_item_year_sort');
select ie_t.raises('別の家族の項目にはチェックを足せない(RLS)', format($$insert into ie_checks (item_id, year, text, sort) values (%L, 2025, 'x', 5)$$, :I2), 'row-level security|foreign key');
:as_dad
select ie_t.eq('パパは、チェックを済ませにできる', ie_t.count(format($$update ie_checks set done_on = '2025-12-20', done_by = %L where item_id = %L and sort = 0 returning 1$$, :dad, :I1)), 1::bigint);
select ie_t.raises('チェックの項目は付け替えられない(列の権限)', format($$update ie_checks set item_id = %L$$, :I1), 'permission denied');
-- 済ませた人は、済みにした本人に固定する(ほかの家族の名前にはできない。#495)。
select ie_t.eq('済ませた人は、済みにしたパパになる', (select done_by::text from ie_checks where item_id = :I1 and sort = 0), '22222222-2222-2222-2222-222222222222');
select ie_t.eq('(パパが、ママの名前で「窓」を済みにしようとする)', ie_t.count(format($$update ie_checks set done_on = '2025-12-21', done_by = %L where item_id = %L and sort = 1 returning 1$$, :mom, :I1)), 1::bigint);
select ie_t.eq('ほかの人の名前を送っても、済ませた人は済みにした本人になる', (select done_by::text from ie_checks where item_id = :I1 and sort = 1), '22222222-2222-2222-2222-222222222222');
:as_mom
select ie_t.eq('(ママが、済んだ「換気扇」の文言を直し、済ませた人を自分にしようとする)', ie_t.count(format($$update ie_checks set text = '換気扇の油', done_by = %L where item_id = %L and sort = 0 returning 1$$, :mom, :I1)), 1::bigint);
select ie_t.eq('済みのまま直しても、済ませた人は変わらない', (select done_by::text from ie_checks where item_id = :I1 and sort = 0), '22222222-2222-2222-2222-222222222222');
select ie_t.eq('(ママが、「窓」をまだに戻す)', ie_t.count(format($$update ie_checks set done_on = null, done_by = %L where item_id = %L and sort = 1 returning 1$$, :dad, :I1)), 1::bigint);
select ie_t.eq('まだに戻すと、済ませた人も空になる', (select done_by from ie_checks where item_id = :I1 and sort = 1), null::uuid);
select ie_t.eq('(ママが、済みのチェックを、パパの名前で足そうとする)', ie_t.count(format($$insert into ie_checks (item_id, year, text, sort, done_on, done_by) values (%L, 2024, '去年の分', 0, '2024-12-20', %L) returning 1$$, :I1, :dad)), 1::bigint);
select ie_t.eq('済みで足しても、済ませた人は足した本人になる', (select done_by::text from ie_checks where item_id = :I1 and year = 2024), '11111111-1111-1111-1111-111111111111');
select ie_t.eq('(足したチェックを消す)', ie_t.count(format($$delete from ie_checks where item_id = %L and year = 2024 returning 1$$, :I1)), 1::bigint);
:as_dad
select ie_t.eq('パパは、メモを書ける', ie_t.count(format($$insert into ie_memos (item_id, year, body) values (%L, 2025, '窓は雨の日に') returning 1$$, :I1)), 1::bigint);
:as_mom
select ie_t.eq('ママは、パパのメモを見られ、直せる', ie_t.count(format($$update ie_memos set body = '窓は曇りの日に' where item_id = %L returning 1$$, :I1)), 1::bigint);
select ie_t.eq('メモを直した人が記録される', (select updated_by::text from ie_memos where item_id = :I1), '11111111-1111-1111-1111-111111111111');
:as_outsider
select ie_t.eq('別の家族の人から、チェックもメモも見えない', ie_t.count('select * from ie_checks') + ie_t.count('select * from ie_memos'), 0::bigint);
select ie_t.denied('別の家族の人は、チェックを消せない', $$delete from ie_checks returning 1$$);

-- =====================================================================
-- 4. 年またぎ(ie_roll_year)
-- =====================================================================
:as_mom
select ie_t.eq('2026年にすると、2025年の2件が写る', ie_roll_year(2026), 2);
select ie_t.eq('写したチェックは未チェック', ie_t.count('select * from ie_checks where year = 2026 and done_on is null'), 2::bigint);
select ie_t.eq('もう一度呼んでも増えない', ie_roll_year(2026), 0);
select ie_t.raises('年がおかしいとエラー', 'select ie_roll_year(1999)', 'invalid year');
:as_outsider
select ie_t.eq('別の家族の人が呼んでも、家族Aの項目は写らない', ie_roll_year(2026), 0);
:as_dad
select ie_t.eq('パパが呼んでも二重にならない', ie_roll_year(2026), 0);
:as_anon
select ie_t.raises('未ログインは呼べない', 'select ie_roll_year(2026)', 'permission denied');

-- =====================================================================
-- 5. 退会・家族を抜ける
-- =====================================================================
:as_postgres
insert into ie_items (id, created_by, title, month) values (:I3, :solo, 'ひとりの項目', 5);
delete from auth.users where id = :solo;
select ie_t.eq('ひとりで使っていた人が退会すると、項目も消える', (select count(*) from ie_items where id = :I3), 0::bigint);
delete from auth.users where id = :mom;
select ie_t.eq('家族のいる人が退会すると、項目は残るおばあちゃんへ移る', (select count(*) from ie_items where created_by = '55555555-5555-5555-5555-555555555555'), 1::bigint);
select ie_t.eq('項目のチェックとメモは残る', (select count(*) from ie_checks where item_id = :I1) + (select count(*) from ie_memos where item_id = :I1), 5::bigint);
select ie_t.eq('退会した人の呼び名は消える', (select count(*) from ie_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);

\o
\echo 'ie RLS tests: all passed'
rollback;
