-- たびノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-tabi.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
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
create schema tabi_t;
grant usage on schema tabi_t to anon, authenticated;

create function tabi_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function tabi_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function tabi_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function tabi_t.raises(label text, sql text, pattern text) returns void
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
create function tabi_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := tabi_t.count(sql);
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
select tabi_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select tabi_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名)
-- =====================================================================
:as_mom
select tabi_t.eq('ママは、自分の呼び名を保存できる', tabi_t.count($$insert into tabi_user_settings (display_name) values ('ママ') returning 1$$), 1::bigint);
select tabi_t.raises('ほかの人の設定は作れない', format($$insert into tabi_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
:as_dad
select tabi_t.eq('パパは、同じ家族のママの呼び名を読める', (select display_name from tabi_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ');
select tabi_t.denied('パパは、ママの呼び名を直せない', $$update tabi_user_settings set display_name = 'x' returning 1$$);
:as_outsider
select tabi_t.eq('別の家族の人から、家族Aの呼び名は見えない', tabi_t.count('select * from tabi_user_settings'), 0::bigint);
:as_anon
select tabi_t.denied('未ログインは、呼び名を読めない', 'select 1 from tabi_user_settings');

-- =====================================================================
-- 2. 場所(tabi_places)
-- =====================================================================
-- A: ママだけの場所 / B: ママが家族にも見せる場所 / W: ママの「行きたい」
:as_mom
select tabi_t.eq('ママは、自分だけの場所を登録できる', tabi_t.count($$insert into tabi_places (id, name, pref, city) values ('aaaaaaaa-0000-0000-0000-0000000000a1', '秘密の浜', '28', '淡路市') returning 1$$), 1::bigint);
select tabi_t.eq('ママは、家族にも見せる場所を登録できる', tabi_t.count($$insert into tabi_places (id, name, pref, city, city_code, g_place_id, shared) values ('bbbbbbbb-0000-0000-0000-0000000000b1', '姫路城', '28', '姫路市', '28201', 'g-himeji', true) returning 1$$), 1::bigint);
select tabi_t.eq('海外の場所は国だけで持てる', tabi_t.count($$insert into tabi_places (id, name, country, shared) values ('cccccccc-0000-0000-0000-0000000000c1', 'ダイヤモンドヘッド', 'US', true) returning 1$$), 1::bigint);
select tabi_t.eq('ママは、「行きたい」を登録できる(共有になる)', tabi_t.count($$insert into tabi_places (id, name, pref, shared, wanted, want_note) values ('ffffffff-0000-0000-0000-0000000000f1', '松江城', '32', true, true, '夏休みに') returning 1$$), 1::bigint);
select tabi_t.eq('登録者は、既定で自分になる', (select created_by from tabi_places where id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), '11111111-1111-1111-1111-111111111111'::uuid);
select tabi_t.eq('共有の既定は「自分だけ」', (select shared from tabi_places where id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), false);
select tabi_t.eq('国の既定は JP', (select country from tabi_places where id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), 'JP');
select tabi_t.raises('「行きたい」は自分だけにできない', $$insert into tabi_places (name, wanted, shared) values ('x', true, false)$$, 'tabi_places_wanted_is_shared');
select tabi_t.raises('ほかの人の名前で場所は登録できない', $$insert into tabi_places (created_by, name) values ('22222222-2222-2222-2222-222222222222', 'x')$$, 'row-level security');
select tabi_t.raises('名前は空にできない', $$insert into tabi_places (name) values ('  ')$$, 'tabi_places_name_check');
select tabi_t.raises('名前は80文字まで', $$insert into tabi_places (name) values (repeat('あ', 81))$$, 'tabi_places_name_check');
select tabi_t.raises('国は大文字2文字', $$insert into tabi_places (name, country) values ('x', 'jp')$$, 'tabi_places_country_check');
select tabi_t.raises('都道府県は日本だけ', $$insert into tabi_places (name, country, pref) values ('x', 'US', '13')$$, 'tabi_places_pref_only_japan');
select tabi_t.raises('都道府県は01〜47だけ', $$insert into tabi_places (name, pref) values ('x', '48')$$, 'tabi_places_pref_check');
select tabi_t.raises('市区町村コードは5桁', $$insert into tabi_places (name, city_code) values ('x', '123')$$, 'tabi_places_city_code_check');

:as_dad
select tabi_t.eq('パパには、家族に見せているB・C・Wだけが見える', (select array_agg(id::text order by id) from tabi_places), array['bbbbbbbb-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-0000000000c1', 'ffffffff-0000-0000-0000-0000000000f1']);
:as_gma
select tabi_t.eq('おばあちゃんにも、B・C・Wだけが見える', tabi_t.count('select * from tabi_places'), 3::bigint);
:as_outsider
select tabi_t.eq('別の家族の人には、ママの場所は見えない(共有していても)', tabi_t.count('select * from tabi_places'), 0::bigint);
:as_solo
select tabi_t.eq('グループに属さない人にも、見えない', tabi_t.count('select * from tabi_places'), 0::bigint);
:as_anon
select tabi_t.denied('未ログインは、場所を読めない', 'select 1 from tabi_places');
select tabi_t.denied('未ログインは、場所を登録できない', $$insert into tabi_places (name) values ('x') returning 1$$);
select tabi_t.raises('未ログインは、判定の関数を呼べない', $$select tabi_can_see_place('bbbbbbbb-0000-0000-0000-0000000000b1')$$, 'permission denied');

-- 共有された場所でも、家族は直せない・共有を切り替えられない・消せない。
:as_dad
select tabi_t.denied('パパは、ママの場所の名前を直せない', $$update tabi_places set name = 'x' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);
select tabi_t.denied('パパは、ママの場所の共有を切り替えられない', $$update tabi_places set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);
select tabi_t.denied('パパは、ママの場所を消せない', $$delete from tabi_places where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);
select tabi_t.denied('パパは、ママの「行きたい」を直接は行ったにできない', $$update tabi_places set wanted = false where id = 'ffffffff-0000-0000-0000-0000000000f1' returning 1$$);

:as_mom
select tabi_t.eq('ママは、共有を「自分だけ」に戻せる', tabi_t.count($$update tabi_places set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_dad
select tabi_t.eq('共有をやめると、パパからは見えなくなる(CとWは見える)', tabi_t.count('select * from tabi_places'), 2::bigint);
:as_mom
select tabi_t.eq('ママは、また家族にも見せられる', tabi_t.count($$update tabi_places set shared = true where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
select tabi_t.raises('「行きたい」のまま共有をやめられない', $$update tabi_places set shared = false where id = 'ffffffff-0000-0000-0000-0000000000f1'$$, 'tabi_places_wanted_is_shared');
select tabi_t.raises('登録した人は書き換えられない', $$update tabi_places set created_by = '22222222-2222-2222-2222-222222222222'$$, 'permission denied');
select tabi_t.raises('作った日は書き換えられない', $$update tabi_places set created_at = now()$$, 'permission denied');

:as_dad
select tabi_t.eq('パパも、自分の場所を登録できる', tabi_t.count($$insert into tabi_places (id, name, pref) values ('dddddddd-0000-0000-0000-0000000000d1', '近所の公園', '28') returning 1$$), 1::bigint);
:as_mom
select tabi_t.eq('パパが登録した自分だけの場所は、ママに見えない', tabi_t.count($$select * from tabi_places where id = 'dddddddd-0000-0000-0000-0000000000d1'$$), 0::bigint);

-- =====================================================================
-- 3. 行った日の記録(tabi_visits)と評価(tabi_ratings)
-- =====================================================================
-- パパが、ママの共有したBに、自分の記録と評価を足す。ママの自分だけのAには足せない。
:as_dad
select tabi_t.eq('パパは、共有された場所に自分の記録を足せる', tabi_t.count($$insert into tabi_visits (id, place_id, visited_on, with_whom, memo) values ('dd000000-0000-0000-0000-0000000000e1', 'bbbbbbbb-0000-0000-0000-0000000000b1', '2026-12-01', array['family'], '天守が大きい') returning 1$$), 1::bigint);
select tabi_t.eq('パパは、その記録に自分の評価を付けられる', tabi_t.count($$insert into tabi_ratings (visit_id, rating) values ('dd000000-0000-0000-0000-0000000000e1', 2) returning 1$$), 1::bigint);
select tabi_t.raises('パパは、ママだけの場所には記録を足せない', $$insert into tabi_visits (place_id) values ('aaaaaaaa-0000-0000-0000-0000000000a1')$$, 'row-level security');
select tabi_t.raises('ほかの人の名前で記録は足せない', $$insert into tabi_visits (place_id, created_by) values ('bbbbbbbb-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111')$$, 'row-level security');
select tabi_t.raises('だれとは決まった3つだけ', $$insert into tabi_visits (place_id, with_whom) values ('dddddddd-0000-0000-0000-0000000000d1', array['friend'])$$, 'tabi_visits_with_whom_check');
select tabi_t.raises('ひとことは500文字まで', $$insert into tabi_visits (place_id, memo) values ('dddddddd-0000-0000-0000-0000000000d1', repeat('あ', 501))$$, 'tabi_visits_memo_check');
select tabi_t.raises('評価は1〜3', $$insert into tabi_ratings (visit_id, rating) values ('dd000000-0000-0000-0000-0000000000e1', 4)$$, 'tabi_ratings_rating_check');

-- ママも、同じ場所Bに自分の記録と評価を足す。評価は人ごと。
:as_mom
select tabi_t.eq('ママは、自分の場所に記録を足せる', tabi_t.count($$insert into tabi_visits (id, place_id, visited_on) values ('11000000-0000-0000-0000-0000000000e2', 'bbbbbbbb-0000-0000-0000-0000000000b1', '2026-12-02') returning 1$$), 1::bigint);
select tabi_t.eq('ママは、自分の評価を付けられる', tabi_t.count($$insert into tabi_ratings (visit_id, rating) values ('11000000-0000-0000-0000-0000000000e2', 1) returning 1$$), 1::bigint);
select tabi_t.eq('ママは、パパの記録にも自分の評価を付けられる', tabi_t.count($$insert into tabi_ratings (visit_id, rating) values ('dd000000-0000-0000-0000-0000000000e1', 1) returning 1$$), 1::bigint);
select tabi_t.raises('ほかの人の名前で評価は付けられない', $$insert into tabi_ratings (visit_id, user_id, rating) values ('11000000-0000-0000-0000-0000000000e2', '22222222-2222-2222-2222-222222222222', 1)$$, 'row-level security');
select tabi_t.eq('ママには、Bの記録が2つ(自分とパパ)見える', tabi_t.count($$select * from tabi_visits where place_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 2::bigint);
select tabi_t.eq('パパの記録へのパパの評価はそのまま(2)', (select rating::int from tabi_ratings where visit_id = 'dd000000-0000-0000-0000-0000000000e1' and user_id = '22222222-2222-2222-2222-222222222222'), 2);
select tabi_t.denied('ママは、パパの記録を直せない', $$update tabi_visits set memo = 'x' where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$);
select tabi_t.denied('ママは、パパの記録を消せない', $$delete from tabi_visits where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$);
select tabi_t.denied('ママは、パパの評価を直せない', $$update tabi_ratings set rating = 3 where user_id = '22222222-2222-2222-2222-222222222222' returning 1$$);
select tabi_t.denied('ママは、パパの評価を消せない', $$delete from tabi_ratings where user_id = '22222222-2222-2222-2222-222222222222' returning 1$$);
select tabi_t.eq('ママは、自分の記録を直せる', tabi_t.count($$update tabi_visits set memo = '朝いちばんが空いている' where id = '11000000-0000-0000-0000-0000000000e2' returning 1$$), 1::bigint);
select tabi_t.eq('ママは、自分の評価を直せる', tabi_t.count($$update tabi_ratings set rating = 2 where user_id = '11111111-1111-1111-1111-111111111111' and visit_id = '11000000-0000-0000-0000-0000000000e2' returning 1$$), 1::bigint);
select tabi_t.raises('記録を、別の場所へ付け替えられない', $$update tabi_visits set place_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' where id = '11000000-0000-0000-0000-0000000000e2'$$, 'permission denied');
select tabi_t.raises('記録した人は書き換えられない', $$update tabi_visits set created_by = '22222222-2222-2222-2222-222222222222' where id = '11000000-0000-0000-0000-0000000000e2'$$, 'permission denied');
select tabi_t.eq('ママには、パパの自分だけの場所の記録は見えない', tabi_t.count($$select * from tabi_visits where place_id = 'dddddddd-0000-0000-0000-0000000000d1'$$), 0::bigint);

:as_gma
select tabi_t.eq('おばあちゃんにも、Bの記録と評価が見える', tabi_t.count('select * from tabi_visits') * 10 + tabi_t.count('select * from tabi_ratings'), 23::bigint);
:as_outsider
select tabi_t.eq('別の家族の人には、記録も評価も見えない', tabi_t.count('select * from tabi_visits') + tabi_t.count('select * from tabi_ratings'), 0::bigint);
select tabi_t.raises('別の家族の人は、共有された場所にも記録を足せない', $$insert into tabi_visits (place_id) values ('bbbbbbbb-0000-0000-0000-0000000000b1')$$, 'row-level security');
:as_solo
select tabi_t.eq('グループに属さない人にも、記録は見えない', tabi_t.count('select * from tabi_visits'), 0::bigint);
:as_anon
select tabi_t.denied('未ログインは、記録を読めない', 'select 1 from tabi_visits');

-- 共有をやめると、その場所の記録と評価は家族から見えなくなる。ただし評価の行は消えない。
:as_mom
select tabi_t.eq('(共有をやめる)', tabi_t.count($$update tabi_places set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_dad
select tabi_t.eq('共有をやめると、パパにはBの記録が見えなくなる', tabi_t.count($$select * from tabi_visits where place_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 0::bigint);
select tabi_t.raises('共有をやめた場所には、記録を足せない', $$insert into tabi_visits (place_id) values ('bbbbbbbb-0000-0000-0000-0000000000b1')$$, 'row-level security');
:as_postgres
select tabi_t.eq('共有をやめても、評価の行は消えない(3件)', (select count(*) from tabi_ratings), 3::bigint);
:as_mom
select tabi_t.eq('(また共有する)', tabi_t.count($$update tabi_places set shared = true where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_dad
select tabi_t.eq('共有を戻すと、パパにも記録と評価が見える', tabi_t.count($$select * from tabi_visits where place_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 2::bigint);

-- =====================================================================
-- 4. 一緒に行った子ども(tabi_visit_children)
-- =====================================================================
:as_postgres
insert into children (id, created_by, name) values
  ('c0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'はる'),
  ('c0000000-0000-0000-0000-000000000002', '44444444-4444-4444-4444-444444444444', 'よその子');
:as_mom
select tabi_t.eq('ママは、自分の記録に子どもを付けられる', tabi_t.count($$insert into tabi_visit_children (visit_id, child_id) values ('11000000-0000-0000-0000-0000000000e2', 'c0000000-0000-0000-0000-000000000001') returning 1$$), 1::bigint);
select tabi_t.raises('別の家族の子どもは付けられない', $$insert into tabi_visit_children (visit_id, child_id) values ('11000000-0000-0000-0000-0000000000e2', 'c0000000-0000-0000-0000-000000000002')$$, 'row-level security');
select tabi_t.raises('ママは、パパの記録に子どもを付けられない', $$insert into tabi_visit_children (visit_id, child_id) values ('dd000000-0000-0000-0000-0000000000e1', 'c0000000-0000-0000-0000-000000000001')$$, 'row-level security');
:as_dad
select tabi_t.eq('パパにも、ママの記録の子どもが見える', tabi_t.count('select * from tabi_visit_children'), 1::bigint);
select tabi_t.denied('パパは、ママの記録の子どもを外せない', $$delete from tabi_visit_children returning 1$$);
:as_outsider
select tabi_t.eq('別の家族の人には見えない', tabi_t.count('select * from tabi_visit_children'), 0::bigint);

-- =====================================================================
-- 5. 行きたい → 行った(tabi_mark_visited)
-- =====================================================================
:as_dad
select tabi_t.eq('パパは、ママの「行きたい」を「行った」にできる(記録が1件増える)', tabi_t.count($$select tabi_mark_visited('ffffffff-0000-0000-0000-0000000000f1', '2026-12-05', array['family'], '来た!', array['c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002']::uuid[], 1::smallint) as id$$), 1::bigint);
select tabi_t.eq('場所は「行きたい」でなくなる', (select wanted from tabi_places where id = 'ffffffff-0000-0000-0000-0000000000f1'), false);
select tabi_t.eq('記録はパパの名前で付く', (select created_by from tabi_visits where place_id = 'ffffffff-0000-0000-0000-0000000000f1'), '22222222-2222-2222-2222-222222222222'::uuid);
select tabi_t.eq('評価も付く', (select count(*) from tabi_ratings r join tabi_visits v on v.id = r.visit_id where v.place_id = 'ffffffff-0000-0000-0000-0000000000f1' and r.user_id = '22222222-2222-2222-2222-222222222222'), 1::bigint);
select tabi_t.eq('子どもは、見られる子だけが付く', (select count(*) from tabi_visit_children c join tabi_visits v on v.id = c.visit_id where v.place_id = 'ffffffff-0000-0000-0000-0000000000f1'), 1::bigint);
select tabi_t.eq('場所の持ち主はママのまま', (select created_by from tabi_places where id = 'ffffffff-0000-0000-0000-0000000000f1'), '11111111-1111-1111-1111-111111111111'::uuid);
select tabi_t.raises('見えない場所は行ったにできない', $$select tabi_mark_visited('aaaaaaaa-0000-0000-0000-0000000000a1')$$, 'place not visible');
:as_outsider
select tabi_t.raises('別の家族の人は呼べない', $$select tabi_mark_visited('ffffffff-0000-0000-0000-0000000000f1')$$, 'place not visible');
:as_anon
select tabi_t.raises('未ログインは呼べない', $$select tabi_mark_visited('ffffffff-0000-0000-0000-0000000000f1')$$, 'permission denied');

-- =====================================================================
-- 6. 写真(tabi_visit_photos と Storage: tabi-photos)
-- =====================================================================
:as_postgres
select tabi_t.eq('写真のバケットは非公開', (select public from storage.buckets where id = 'tabi-photos'), false);

:as_mom
select tabi_t.eq('ママは、自分のフォルダへ写真を送れる', tabi_t.count($$insert into storage.objects (bucket_id, name) values
  ('tabi-photos', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e2/11111111-aaaa-0000-0000-000000000001.jpg'),
  ('tabi-photos', '11111111-1111-1111-1111-111111111111/unused.jpg') returning 1$$), 2::bigint);
select tabi_t.raises('ほかの人のフォルダへは送れない', $$insert into storage.objects (bucket_id, name) values ('tabi-photos', '22222222-2222-2222-2222-222222222222/x.jpg')$$, 'row-level security');
select tabi_t.raises('写真のパスの形が違うものは入れられない', $$insert into tabi_visit_photos (id, visit_id, path) values (gen_random_uuid(), '11000000-0000-0000-0000-0000000000e2', 'x/y.jpg')$$, 'tabi_visit_photos_path_shape');
select tabi_t.eq('ママは、自分の記録に写真を付けられる', tabi_t.count($$insert into tabi_visit_photos (id, visit_id, path) values ('11111111-aaaa-0000-0000-000000000001', '11000000-0000-0000-0000-0000000000e2', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e2/11111111-aaaa-0000-0000-000000000001.jpg') returning 1$$), 1::bigint);
select tabi_t.raises('ママは、パパの記録に写真を付けられない', $$insert into tabi_visit_photos (id, visit_id, path) values ('11111111-aaaa-0000-0000-000000000002', 'dd000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1/11111111-aaaa-0000-0000-000000000002.jpg')$$, 'row-level security');
select tabi_t.eq('ママには、自分の写真が2つ(使用中と後始末待ち)見える', tabi_t.count($$select * from storage.objects where bucket_id = 'tabi-photos'$$), 2::bigint);

:as_dad
select tabi_t.eq('パパには、記録が見える写真だけが見える(使われていない写真は見えない)', tabi_t.count($$select * from storage.objects where bucket_id = 'tabi-photos'$$), 1::bigint);
select tabi_t.eq('パパには、写真の行も見える', tabi_t.count('select * from tabi_visit_photos'), 1::bigint);
select tabi_t.raises('パパは、ママのフォルダへは送れない', $$insert into storage.objects (bucket_id, name) values ('tabi-photos', '11111111-1111-1111-1111-111111111111/dad.jpg')$$, 'row-level security');
select tabi_t.denied('パパは、ママの写真を消せない', $$delete from storage.objects where name like '11111111-%' returning 1$$);
select tabi_t.denied('パパは、ママの写真の行を消せない', $$delete from tabi_visit_photos returning 1$$);
:as_outsider
select tabi_t.eq('別の家族の人には、写真は見えない', tabi_t.count($$select * from storage.objects where bucket_id = 'tabi-photos'$$) + tabi_t.count('select * from tabi_visit_photos'), 0::bigint);
:as_anon
select tabi_t.eq('未ログインでは、写真は見えない', tabi_t.count($$select * from storage.objects where bucket_id = 'tabi-photos'$$), 0::bigint);

:as_mom
select tabi_t.eq('ママは、使われていない自分の写真を消せる', tabi_t.count($$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$), 1::bigint);

-- パパも、ママの場所Bの自分の記録に写真を付ける(パパのフォルダ。ママは消せない)。
:as_dad
select tabi_t.eq('(パパが、自分のフォルダへ写真を送る)', tabi_t.count($$insert into storage.objects (bucket_id, name) values ('tabi-photos', '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1/22222222-aaaa-0000-0000-000000000001.jpg') returning 1$$), 1::bigint);
select tabi_t.eq('パパは、自分の記録に写真を付けられる', tabi_t.count($$insert into tabi_visit_photos (id, visit_id, path) values ('22222222-aaaa-0000-0000-000000000001', 'dd000000-0000-0000-0000-0000000000e1', '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1/22222222-aaaa-0000-0000-000000000001.jpg') returning 1$$), 1::bigint);
:as_postgres
select tabi_t.eq('写真を付けただけでは、消す予定には入らない(#492)', (select count(*) from storage_cleanup_queue), 0::bigint);

-- =====================================================================
-- 7. 場所を消す
-- =====================================================================
:as_mom
select tabi_t.eq('ママは、自分の場所を消せる(Cは記録なし)', tabi_t.count($$delete from tabi_places where id = 'cccccccc-0000-0000-0000-0000000000c1' returning 1$$), 1::bigint);
select tabi_t.eq('場所を消すと、その場所の記録(パパの分も)・評価・写真の行も消える', tabi_t.count($$delete from tabi_places where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_postgres
select tabi_t.eq('Bの記録は残っていない', (select count(*) from tabi_visits where place_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'), 0::bigint);
select tabi_t.eq('Bの写真の行は残っていない', (select count(*) from tabi_visit_photos), 0::bigint);
select tabi_t.eq('場所を消すと、記録の写真が(パパが付けた写真も)消す予定に入る(#492)',
  (select array_agg(bucket || ':' || path order by path) from storage_cleanup_queue),
  array['tabi-photos:11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e2/11111111-aaaa-0000-0000-000000000001.jpg',
        'tabi-photos:22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1/22222222-aaaa-0000-0000-000000000001.jpg']);
delete from storage_cleanup_queue;
:as_dad
select tabi_t.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select tabi_t.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('tabi-photos', 'x.jpg')$$, 'permission denied');
:as_anon
select tabi_t.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');

-- =====================================================================
-- 8. 場所の検索の回数の上限(tabi_take_places_api_quota)
-- =====================================================================
:as_dad
select tabi_t.eq('パパは、1分に60回まで使える', (select count(*) filter (where ok) from (select tabi_take_places_api_quota() as ok from generate_series(1, 60)) t), 60::bigint);
select tabi_t.eq('61回目は上限', tabi_take_places_api_quota(), false);
select tabi_t.eq('上限のあとも上限のまま', tabi_take_places_api_quota(), false);
:as_mom
select tabi_t.eq('ママの数は、パパの数と別に数える', tabi_take_places_api_quota(), true);
:as_postgres
select tabi_t.eq('数は上限+1で止まる', (select hits from tabi_places_api_quota where user_id = :dad), 61);
update tabi_places_api_quota set window_started_at = now() - interval '61 seconds' where user_id = :dad;
:as_dad
select tabi_t.eq('1分たてば、また使える', tabi_take_places_api_quota(), true);
:as_postgres
select tabi_t.eq('区切りを始め直すと、数は1から', (select hits from tabi_places_api_quota where user_id = :dad), 1);
:as_dad
select tabi_t.denied('利用者は、回数の表を読めない', 'select * from tabi_places_api_quota');
select tabi_t.raises('利用者は、回数の表に書けない', $$insert into tabi_places_api_quota (user_id, hits) values ('22222222-2222-2222-2222-222222222222', 0)$$, 'permission denied');
select tabi_t.raises('利用者は、回数の表を直せない', $$update tabi_places_api_quota set hits = 0$$, 'permission denied');
select tabi_t.raises('利用者は、回数の表の行を消せない', $$delete from tabi_places_api_quota$$, 'permission denied');
:as_anon
select tabi_t.raises('未ログインは、回数の関数を呼べない', $$select tabi_take_places_api_quota()$$, 'permission denied');

-- =====================================================================
-- 9. 退会
-- =====================================================================
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select tabi_t.eq('退会した人の、場所の検索の回数の行も消える', (select count(*) from tabi_places_api_quota where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select tabi_t.eq('退会した人の呼び名は消える', (select count(*) from tabi_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select tabi_t.eq('退会した人の場所は消える', (select count(*) from tabi_places where created_by = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select tabi_t.eq('退会した人の記録は消える', (select count(*) from tabi_visits where created_by = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select tabi_t.eq('ほかの人の場所は残る(パパの公園)', (select count(*) from tabi_places), 1::bigint);

-- =====================================================================
-- 退会のときの引き継ぎ(tabi_handover_on_account_delete)
-- =====================================================================
:as_postgres
insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', 'leaver@example.com'),
  ('a1000000-0000-0000-0000-000000000002', 'stayer@example.com'),
  ('a1000000-0000-0000-0000-000000000003', 'ex@example.com');
insert into groups (id, name) values ('a1000000-0000-0000-0000-0000000000aa', '引き継ぎの家族');
insert into group_members (group_id, user_id) values
  ('a1000000-0000-0000-0000-0000000000aa', 'a1000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-0000000000aa', 'a1000000-0000-0000-0000-000000000002');
insert into tabi_places (id, created_by, name, shared) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', '場所1', true),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000001', '場所2', true),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', '場所3', true);
insert into tabi_visits (place_id, created_by, created_at) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', '2026-01-01'),
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000003', '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000002', '2026-01-03'),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000003', '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', '2026-01-01');
select tabi_t.eq('利用者は引き継ぎの関数を呼べない', has_function_privilege('authenticated', 'tabi_handover_on_account_delete(uuid)', 'execute'), false);
select tabi_t.eq('未ログインも引き継ぎの関数を呼べない', has_function_privilege('anon', 'tabi_handover_on_account_delete(uuid)', 'execute'), false);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000002';
select tabi_t.eq('家族から抜けるだけでは移らない', (select count(*) from tabi_places where created_by = 'a1000000-0000-0000-0000-000000000001'), 3::bigint);
insert into group_members (group_id, user_id) values
  ('a1000000-0000-0000-0000-0000000000aa', 'a1000000-0000-0000-0000-000000000002');
select tabi_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select tabi_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select tabi_t.eq('家族の記録があるものは家族へ移る(先に記録した元家族より、いまの家族が優先)', (select created_by from tabi_places where id = 'a1000000-0000-0000-0000-0000000000b1'), 'a1000000-0000-0000-0000-000000000002'::uuid);
select tabi_t.eq('元家族の記録だけがあるものは、その人へ移る', (select created_by from tabi_places where id = 'a1000000-0000-0000-0000-0000000000b2'), 'a1000000-0000-0000-0000-000000000003'::uuid);
select tabi_t.eq('本人の記録しか無いものは移らない', (select created_by from tabi_places where id = 'a1000000-0000-0000-0000-0000000000b3'), 'a1000000-0000-0000-0000-000000000001'::uuid);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000001';
delete from auth.users where id = 'a1000000-0000-0000-0000-000000000001';
select tabi_t.eq('退会のあとも、ほかの人の記録はすべて残る', (select count(*) from tabi_visits where place_id in ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-0000000000b3')), 3::bigint);
select tabi_t.eq('本人の記録しか無かったものは、退会で消える', (select count(*) from tabi_places where id = 'a1000000-0000-0000-0000-0000000000b3'), 0::bigint);

\o
\echo 'tabi RLS tests: all passed'
rollback;
