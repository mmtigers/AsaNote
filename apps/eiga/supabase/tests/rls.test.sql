-- えいがノートの権限(RLS・列の権限・関数)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-eiga.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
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
create schema eiga_t;
grant usage on schema eiga_t to anon, authenticated;

create function eiga_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function eiga_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function eiga_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function eiga_t.raises(label text, sql text, pattern text) returns void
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
create function eiga_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := eiga_t.count(sql);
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
select eiga_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select eiga_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名)
-- =====================================================================
:as_mom
select eiga_t.eq('ママは、自分の呼び名を保存できる', eiga_t.count($$insert into eiga_user_settings (display_name) values ('ママ') returning 1$$), 1::bigint);
select eiga_t.raises('ほかの人の設定は作れない', format($$insert into eiga_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
select eiga_t.raises('呼び名は20文字まで', $$update eiga_user_settings set display_name = repeat('あ', 21)$$, 'display_name_check');
:as_dad
select eiga_t.eq('パパは、同じ家族のママの呼び名を読める', (select display_name from eiga_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ');
select eiga_t.denied('パパは、ママの呼び名を直せない', $$update eiga_user_settings set display_name = 'x' returning 1$$);
:as_outsider
select eiga_t.eq('別の家族の人から、家族Aの呼び名は見えない', eiga_t.count('select * from eiga_user_settings'), 0::bigint);
:as_anon
select eiga_t.denied('未ログインは、呼び名を読めない', 'select 1 from eiga_user_settings');

-- =====================================================================
-- 2. 見られる範囲の判定(eiga_can_see_owner)
-- =====================================================================
:as_mom
select eiga_t.eq('自分は見える', eiga_can_see_owner('11111111-1111-1111-1111-111111111111'), true);
select eiga_t.eq('同じ家族は見える', eiga_can_see_owner('22222222-2222-2222-2222-222222222222'), true);
select eiga_t.eq('別の家族は見えない', eiga_can_see_owner('44444444-4444-4444-4444-444444444444'), false);
select eiga_t.eq('ひとりの人も、グループが違えば見えない', eiga_can_see_owner('33333333-3333-3333-3333-333333333333'), false);
:as_anon
select eiga_t.raises('未ログインは、判定の関数を呼べない', $$select eiga_can_see_owner('11111111-1111-1111-1111-111111111111')$$, 'permission denied');

-- =====================================================================
-- 3. 映画・子どもへのオススメ(家族に見えるのは、オススメした映画だけ)
-- =====================================================================
:as_postgres
insert into children (id, created_by, name, birth_date) values
  ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '智矢', '2020-03-01');

:as_mom
select eiga_t.eq('ママは映画を登録できる(既定は自分だけ)', eiga_t.count($$insert into eiga_movies (id, title, genres) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ひとりで観たい映画', '{ミステリー・サスペンス}') returning 1$$), 1::bigint);
select eiga_t.eq('家族にオススメの映画', eiga_t.count($$insert into eiga_movies (id, title, recommend_family) values ('aaaaaaaa-0000-0000-0000-000000000002', '家族にオススメ', true) returning 1$$), 1::bigint);
select eiga_t.eq('子どもだけにオススメの映画', eiga_t.count($$insert into eiga_movies (id, title) values ('aaaaaaaa-0000-0000-0000-000000000003', '智矢にオススメ') returning 1$$), 1::bigint);
select eiga_t.eq('子どもへのオススメを付けられる', eiga_t.count($$insert into eiga_kid_recommends (movie_id, child_id, stage) values ('aaaaaaaa-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000001', 'elem') returning 1$$), 1::bigint);
select eiga_t.raises('ジャンルは決まった9つだけ', $$insert into eiga_movies (title, genres) values ('x', '{カンフー}')$$, 'genres_check');
select eiga_t.raises('時期は決まった6つだけ', $$update eiga_kid_recommends set stage = 'baby'$$, 'stage_check');
select eiga_t.raises('ほかの人の名前で登録できない', $$insert into eiga_movies (created_by, title) values ('22222222-2222-2222-2222-222222222222', 'x')$$, 'row-level security');
select eiga_t.eq('自分には3本とも見える', eiga_t.count('select * from eiga_movies'), 3::bigint);

:as_dad
select eiga_t.eq('パパには、オススメした2本だけ見える', eiga_t.count('select * from eiga_movies'), 2::bigint);
select eiga_t.eq('自分だけの映画は見えない', eiga_t.count($$select * from eiga_movies where title = 'ひとりで観たい映画'$$), 0::bigint);
select eiga_t.eq('見える映画かの判定(オススメあり)', eiga_can_see_movie('aaaaaaaa-0000-0000-0000-000000000002'), true);
select eiga_t.eq('見える映画かの判定(自分だけ)', eiga_can_see_movie('aaaaaaaa-0000-0000-0000-000000000001'), false);
select eiga_t.eq('子どものオススメも読める', eiga_t.count('select * from eiga_kid_recommends'), 1::bigint);
select eiga_t.denied('家族の映画は直せない', $$update eiga_movies set title = 'x' returning 1$$);
select eiga_t.denied('家族の映画は消せない', $$delete from eiga_movies returning 1$$);
select eiga_t.raises('家族の映画のオススメは付けられない', $$insert into eiga_kid_recommends (movie_id, child_id) values ('aaaaaaaa-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001')$$, 'row-level security');
select eiga_t.denied('家族の映画のオススメは外せない', $$delete from eiga_kid_recommends returning 1$$);

:as_outsider
select eiga_t.eq('別の家族には1本も見えない', eiga_t.count('select * from eiga_movies'), 0::bigint);
select eiga_t.eq('別の家族には子どものオススメも見えない', eiga_t.count('select * from eiga_kid_recommends'), 0::bigint);
:as_solo
select eiga_t.eq('グループなしの人にも見えない', eiga_t.count('select * from eiga_movies'), 0::bigint);
:as_anon
select eiga_t.denied('未ログインは映画を読めない', 'select 1 from eiga_movies');
select eiga_t.raises('未ログインは見える映画の判定を呼べない', $$select eiga_can_see_movie('aaaaaaaa-0000-0000-0000-000000000002')$$, 'permission denied');

:as_mom
select eiga_t.eq('オススメを外すと、家族に見えなくなる', eiga_t.count($$update eiga_movies set recommend_family = false where id = 'aaaaaaaa-0000-0000-0000-000000000002' returning 1$$), 1::bigint);
:as_dad
select eiga_t.eq('(切り替え後)パパには子どものオススメの1本だけ', eiga_t.count('select * from eiga_movies'), 1::bigint);
:as_mom
select eiga_t.raises('登録した人は変えられない', $$update eiga_movies set created_by = '22222222-2222-2222-2222-222222222222'$$, 'permission denied');
select eiga_t.eq('もう一度オススメにする', eiga_t.count($$update eiga_movies set recommend_family = true where id = 'aaaaaaaa-0000-0000-0000-000000000002' returning 1$$), 1::bigint);

-- =====================================================================
-- 4. 観た記録(自分の記録は自分だけ。家族の映画にも足せる)
-- =====================================================================
:as_mom
select eiga_t.eq('ママは自分の映画に記録を足せる', eiga_t.count($$insert into eiga_watches (id, movie_id, watched_on, place, venue, with_whom, rating) values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', 'theater', '駅前の映画館', 'alone', 3) returning 1$$), 1::bigint);
select eiga_t.raises('家で観たときは映画館の名前を持てない', $$insert into eiga_watches (movie_id, watched_on, place, venue, with_whom) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-02', 'home', 'x', 'alone')$$, 'eiga_watches_check');
select eiga_t.raises('評価は1〜3', $$insert into eiga_watches (movie_id, watched_on, place, with_whom, rating) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-02', 'home', 'alone', 4)$$, 'rating_check');
:as_dad
select eiga_t.eq('パパは、家族にオススメの映画に記録を足せる', eiga_t.count($$insert into eiga_watches (id, movie_id, watched_on, place, with_whom, kids_reaction) values ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', 'home', 'family', 3) returning 1$$), 1::bigint);
select eiga_t.raises('見えない映画(自分だけ)には記録を足せない', $$insert into eiga_watches (movie_id, watched_on, place, with_whom) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-03', 'home', 'alone')$$, 'row-level security');
select eiga_t.raises('ほかの人の名前で記録できない', $$insert into eiga_watches (created_by, movie_id, watched_on, place, with_whom) values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', 'home', 'alone')$$, 'row-level security');
select eiga_t.eq('パパには、自分の記録だけ見える(ママの記録は見えない)', eiga_t.count('select * from eiga_watches'), 1::bigint);
select eiga_t.denied('ママの記録は直せない', $$update eiga_watches set comment = 'x' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$);
select eiga_t.denied('ママの記録は消せない', $$delete from eiga_watches where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$);
select eiga_t.eq('自分の記録は直せる', eiga_t.count($$update eiga_watches set comment = 'おもしろかった' where id = 'bbbbbbbb-0000-0000-0000-000000000002' returning 1$$), 1::bigint);
select eiga_t.raises('記録の映画は付け替えられない', $$update eiga_watches set movie_id = 'aaaaaaaa-0000-0000-0000-000000000003'$$, 'permission denied');
:as_mom
select eiga_t.eq('ママにも、パパの記録は見えない', eiga_t.count($$select * from eiga_watches where created_by = '22222222-2222-2222-2222-222222222222'$$), 0::bigint);
:as_outsider
select eiga_t.eq('別の家族に記録は見えない', eiga_t.count('select * from eiga_watches'), 0::bigint);
select eiga_t.raises('別の家族は記録を足せない', $$insert into eiga_watches (movie_id, watched_on, place, with_whom) values ('aaaaaaaa-0000-0000-0000-000000000002', '2026-12-03', 'home', 'alone')$$, 'row-level security');
:as_anon
select eiga_t.denied('未ログインは記録を読めない', 'select 1 from eiga_watches');

-- =====================================================================
-- 5. ランキング(自分だけ)
-- =====================================================================
:as_dad
select eiga_t.eq('パパは、見える映画をランキングに入れられる', eiga_t.count($$insert into eiga_rankings (movie_id, rank_key) values ('aaaaaaaa-0000-0000-0000-000000000002', 1) returning 1$$), 1::bigint);
select eiga_t.raises('見えない映画は入れられない', $$insert into eiga_rankings (movie_id, rank_key) values ('aaaaaaaa-0000-0000-0000-000000000001', 2)$$, 'row-level security');
select eiga_t.raises('ほかの人の名前では入れられない', $$insert into eiga_rankings (user_id, movie_id, rank_key) values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000003', 2)$$, 'row-level security');
select eiga_t.raises('同じ映画は1回だけ', $$insert into eiga_rankings (movie_id, rank_key) values ('aaaaaaaa-0000-0000-0000-000000000002', 5)$$, 'duplicate key');
select eiga_t.eq('並べ替えられる', eiga_t.count($$update eiga_rankings set rank_key = 0.5 returning 1$$), 1::bigint);
select eiga_t.raises('映画の付け替えはできない', $$update eiga_rankings set movie_id = 'aaaaaaaa-0000-0000-0000-000000000003'$$, 'permission denied');
:as_mom
select eiga_t.eq('ママに、パパの順位は見えない', eiga_t.count('select * from eiga_rankings'), 0::bigint);
select eiga_t.denied('パパの順位は消せない', $$delete from eiga_rankings returning 1$$);
select eiga_t.eq('ママは自分の映画をランキングに入れられる', eiga_t.count($$insert into eiga_rankings (movie_id, rank_key) values ('aaaaaaaa-0000-0000-0000-000000000001', 1) returning 1$$), 1::bigint);
:as_outsider
select eiga_t.eq('別の家族に順位は見えない', eiga_t.count('select * from eiga_rankings'), 0::bigint);
:as_anon
select eiga_t.denied('未ログインは順位を読めない', 'select 1 from eiga_rankings');

-- =====================================================================
-- 6. 映画を消す・退会
-- =====================================================================
:as_mom
select eiga_t.eq('ママが映画を消すと、記録・順位・オススメも一緒に消える', eiga_t.count($$delete from eiga_movies where id = 'aaaaaaaa-0000-0000-0000-000000000002' returning 1$$), 1::bigint);
:as_dad
select eiga_t.eq('パパの記録も消える', eiga_t.count($$select * from eiga_watches where movie_id = 'aaaaaaaa-0000-0000-0000-000000000002'$$), 0::bigint);
select eiga_t.eq('パパの順位も消える', eiga_t.count('select * from eiga_rankings'), 0::bigint);
:as_postgres
insert into eiga_movies (id, created_by, title) values ('aaaaaaaa-0000-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111', '子ども削除の確認');
insert into eiga_kid_recommends (movie_id, child_id) values ('aaaaaaaa-0000-0000-0000-000000000009', 'dddddddd-0000-0000-0000-000000000001');
delete from children where id = 'dddddddd-0000-0000-0000-000000000001';
select eiga_t.eq('子どもを消すと、その子へのオススメも消える', (select count(*) from eiga_kid_recommends where child_id = 'dddddddd-0000-0000-0000-000000000001'), 0::bigint);

-- =====================================================================
-- 7. 退会
-- =====================================================================
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select eiga_t.eq('退会した人の呼び名は消える', (select count(*) from eiga_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select eiga_t.eq('退会した人の映画・記録・順位も消える', (select count(*) from eiga_movies where created_by = '11111111-1111-1111-1111-111111111111') + (select count(*) from eiga_watches where created_by = '11111111-1111-1111-1111-111111111111') + (select count(*) from eiga_rankings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);

-- =====================================================================
-- 退会のときの引き継ぎ(eiga_handover_on_account_delete)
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
insert into eiga_movies (id, created_by, title, recommend_family) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', '映画1', true),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000001', '映画2', true),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', '映画3', true);
insert into eiga_watches (movie_id, created_by, watched_on, place, with_whom, created_at) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', '2026-01-01', 'home', 'alone', '2026-01-01'),
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000003', '2026-01-02', 'home', 'alone', '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000003', '2026-01-02', 'home', 'alone', '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', '2026-01-01', 'home', 'alone', '2026-01-01');
insert into eiga_rankings (user_id, movie_id, rank_key) values ('a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-0000000000b1', 1);
select eiga_t.eq('利用者は引き継ぎの関数を呼べない', has_function_privilege('authenticated', 'eiga_handover_on_account_delete(uuid)', 'execute'), false);
select eiga_t.eq('未ログインも引き継ぎの関数を呼べない', has_function_privilege('anon', 'eiga_handover_on_account_delete(uuid)', 'execute'), false);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000002';
select eiga_t.eq('家族から抜けるだけでは移らない', (select count(*) from eiga_movies where created_by = 'a1000000-0000-0000-0000-000000000001'), 3::bigint);
insert into group_members (group_id, user_id) values
  ('a1000000-0000-0000-0000-0000000000aa', 'a1000000-0000-0000-0000-000000000002');
select eiga_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select eiga_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select eiga_t.eq('家族の記録があるものは家族へ移る(先に記録した元家族より、いまの家族が優先)', (select created_by from eiga_movies where id = 'a1000000-0000-0000-0000-0000000000b1'), 'a1000000-0000-0000-0000-000000000002'::uuid);
select eiga_t.eq('元家族の記録だけがあるものは、その人へ移る', (select created_by from eiga_movies where id = 'a1000000-0000-0000-0000-0000000000b2'), 'a1000000-0000-0000-0000-000000000003'::uuid);
select eiga_t.eq('本人の記録しか無いものは移らない', (select created_by from eiga_movies where id = 'a1000000-0000-0000-0000-0000000000b3'), 'a1000000-0000-0000-0000-000000000001'::uuid);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000001';
delete from auth.users where id = 'a1000000-0000-0000-0000-000000000001';
select eiga_t.eq('退会のあとも、ほかの人の記録はすべて残る', ((select count(*) from eiga_watches where movie_id in ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-0000000000b3')) + (select count(*) from eiga_rankings where movie_id in ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-0000000000b3'))), 3::bigint);
select eiga_t.eq('本人の記録しか無かったものは、退会で消える', (select count(*) from eiga_movies where id = 'a1000000-0000-0000-0000-0000000000b3'), 0::bigint);

\o
\echo 'eiga RLS tests: all passed'
rollback;
