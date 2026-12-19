-- ごはんノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-gohan.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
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
create schema gh_test;
grant usage on schema gh_test to anon, authenticated;

create function gh_test.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function gh_test.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function gh_test.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function gh_test.raises(label text, sql text, pattern text) returns void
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
create function gh_test.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := gh_test.count(sql);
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

\set hana '''aaaaaaaa-0000-0000-0000-000000000001'''
\set ken  '''aaaaaaaa-0000-0000-0000-000000000004'''

insert into auth.users (id, email) values
  (:mom, 'mom@example.com'), (:dad, 'dad@example.com'), (:solo, 'solo@example.com'),
  (:outsider, 'outsider@example.com'), (:gma, 'gma@example.com');

-- 家族(グループ)と子どもは、あさノートなどの画面で作られている前提で、直接用意する。
-- 家族を抜けたときの移し先(最も早く参加した人)を確かめるため、参加した日時をずらす。
insert into groups (id, name, created_by) values
  ('cccccccc-0000-0000-0000-00000000000a', '家族A', :mom), ('cccccccc-0000-0000-0000-00000000000b', '家族B', :outsider);
insert into group_members (group_id, user_id, joined_at) values
  ('cccccccc-0000-0000-0000-00000000000a', :mom, '2025-01-01 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000a', :gma, '2025-01-02 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000a', :dad, '2025-01-03 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000b', :outsider, '2025-01-01 09:00+09');
insert into children (id, created_by, name, birth_date) values
  (:hana, :mom, 'はな', '2021-08-20'), (:ken, :outsider, 'けん', '2020-04-02');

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
select gh_test.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select gh_test.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

\set R1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set R3 '''bbbbbbbb-0000-0000-0000-000000000003'''
\set R4 '''bbbbbbbb-0000-0000-0000-000000000004'''

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名)
-- =====================================================================
:as_mom
select gh_test.eq('ママは、自分の呼び名を保存できる',
  gh_test.count($$insert into gohan_user_settings (display_name) values ('ママ') returning 1$$), 1::bigint);
select gh_test.raises('ほかの人の設定は作れない',
  format($$insert into gohan_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
select gh_test.raises('呼び名は20文字まで', $$update gohan_user_settings set display_name = repeat('あ', 21)$$, 'display_name_check');
select gh_test.raises('持ち主(user_id)は書き換えられない(列の権限)', format($$update gohan_user_settings set user_id = %L$$, :dad), 'permission denied');
:as_dad
select gh_test.eq('パパは、同じ家族のママの呼び名を読める', (select display_name from gohan_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ');
select gh_test.denied('パパは、ママの呼び名を直せない', $$update gohan_user_settings set display_name = 'x' returning 1$$);
:as_outsider
select gh_test.eq('別の家族の人から、家族Aの呼び名は見えない', gh_test.count('select * from gohan_user_settings'), 0::bigint);

-- =====================================================================
-- 2. レシピ
-- =====================================================================
:as_mom
select gh_test.eq('ママは、レシピを足せる',
  gh_test.count($$insert into gohan_recipes (id, no, name, category, builtin_key) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '肉じゃが', 'main', 'nikujaga') returning 1$$), 1::bigint);
select gh_test.eq('作った人(created_by)は、サーバーが自分にする', (select created_by::text from gohan_recipes where id = :R1), '11111111-1111-1111-1111-111111111111');
select gh_test.eq('既定の定番は v1、隠していない', (select best_version || '/' || hidden from gohan_recipes where id = :R1), '1/false');
select gh_test.raises('同じ人は、はじめの同じ料理を二重に作れない',
  $$insert into gohan_recipes (no, name, builtin_key) values (1, '肉じゃが', 'nikujaga')$$, 'uq_gohan_recipes_builtin');
select gh_test.raises('ほかの人の名前では足せない', format($$insert into gohan_recipes (no, name, created_by) values (21, 'x', %L)$$, :dad), 'row-level security');
select gh_test.raises('料理名は必須(空白だけも不可)', $$insert into gohan_recipes (no, name) values (21, '   ')$$, 'name_check');
select gh_test.raises('料理名は50文字まで', format($$insert into gohan_recipes (no, name) values (21, %L)$$, repeat('あ', 51)), 'name_check');
select gh_test.raises('分類は5つだけ', $$insert into gohan_recipes (no, name, category) values (21, 'x', 'drink')$$, 'category_check');
select gh_test.raises('リンクは http(s) だけ', $$insert into gohan_recipes (no, name, url) values (21, 'x', 'javascript:alert(1)')$$, 'url_check');
select gh_test.raises('材料と作り方は5000文字まで', format($$insert into gohan_recipes (no, name, body) values (21, 'x', %L)$$, repeat('あ', 5001)), 'body_check');
select gh_test.raises('次への一言は100文字まで', format($$insert into gohan_recipes (no, name, next_note) values (21, 'x', %L)$$, repeat('あ', 101)), 'next_note_check');
select gh_test.ok('版1を足せる', $$insert into gohan_versions (recipe_id, n, change) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '本のとおり')$$);

:as_dad
select gh_test.eq('パパは、同じ家族のママのレシピを読める', gh_test.count('select * from gohan_recipes'), 1::bigint);
select gh_test.eq('パパは、ママのレシピを直せる(同じ家族)',
  gh_test.count($$update gohan_recipes set body = 'じゃがいも 3個', next_note = '大きめに切る' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select gh_test.raises('作った人は書き換えられない(列の権限)', format($$update gohan_recipes set created_by = %L$$, :dad), 'permission denied');
select gh_test.raises('番号は書き換えられない(列の権限)', $$update gohan_recipes set no = 5$$, 'permission denied');
select gh_test.raises('はじめの料理の印は書き換えられない(列の権限)', $$update gohan_recipes set builtin_key = 'x'$$, 'permission denied');
select gh_test.raises('無い版は定番にできない', $$update gohan_recipes set best_version = 3$$, 'gohan_best_version_missing');
select gh_test.ok('パパも、はじめの肉じゃがを自分の行として作れる(家族の中での重なりは許す)',
  $$insert into gohan_recipes (id, no, name, builtin_key) values ('bbbbbbbb-0000-0000-0000-000000000002', 1, '肉じゃが', 'nikujaga')$$);
select gh_test.ok('パパは、自分で足したレシピを作れる', $$insert into gohan_recipes (id, no, name, category) values ('bbbbbbbb-0000-0000-0000-000000000004', 21, '筑前煮', 'main')$$);
select gh_test.ok('版1', $$insert into gohan_versions (recipe_id, n) values ('bbbbbbbb-0000-0000-0000-000000000002', 1), ('bbbbbbbb-0000-0000-0000-000000000004', 1)$$);

:as_solo
select gh_test.ok('ひとりで使う人も、レシピを足せる', $$insert into gohan_recipes (id, no, name) values ('bbbbbbbb-0000-0000-0000-000000000003', 1, 'カレー')$$);
select gh_test.eq('ひとりで使う人から、家族Aのレシピは見えない', gh_test.count('select * from gohan_recipes'), 1::bigint);
:as_outsider
select gh_test.eq('別の家族の人から、家族Aのレシピは見えない', gh_test.count('select * from gohan_recipes'), 0::bigint);
select gh_test.denied('別の家族の人は、家族Aのレシピを直せない', $$update gohan_recipes set name = 'x' returning 1$$);
select gh_test.denied('別の家族の人は、家族Aのレシピを消せない', $$delete from gohan_recipes returning 1$$);
:as_anon
select gh_test.eq('未ログインでは、レシピは見えない', gh_test.count('select * from gohan_recipes'), 0::bigint);
select gh_test.raises('未ログインでは、レシピを足せない', $$insert into gohan_recipes (no, name) values (1, 'x')$$, 'permission denied|row-level security|null value');

-- =====================================================================
-- 3. 版(元の版・変えた点)と、定番の切り替え
-- =====================================================================
:as_mom
select gh_test.ok('v2(v1から)を足せる',
  $$insert into gohan_versions (recipe_id, n, base, change, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 2, 1, 'しょうゆ 大さじ2.5',
    '[{"item":"しょうゆ","from":"大さじ3","to":"大さじ2.5"}]')$$);
select gh_test.ok('v3(v2から。材料は省略)を足せる',
  $$insert into gohan_versions (recipe_id, n, base, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 3, 2, '[{"to":"砂糖 多め"}]')$$);
select gh_test.raises('同じ番号の版は二重に足せない(家族が同時に記録したとき)', $$insert into gohan_versions (recipe_id, n, base) values ('bbbbbbbb-0000-0000-0000-000000000001', 2, 1)$$, 'gohan_versions_pkey');
select gh_test.raises('v1 は元の版を持たない', $$insert into gohan_versions (recipe_id, n, base) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, 1)$$, 'gohan_versions_base_check|gohan_versions_pkey');
select gh_test.raises('元の版は、自分より前の番号', $$insert into gohan_versions (recipe_id, n, base) values ('bbbbbbbb-0000-0000-0000-000000000001', 4, 4)$$, 'gohan_versions_base_check');
select gh_test.raises('v2 以降は元の版が要る', $$insert into gohan_versions (recipe_id, n) values ('bbbbbbbb-0000-0000-0000-000000000001', 4)$$, 'gohan_versions_base_check');
select gh_test.raises('変えた点は配列', $$insert into gohan_versions (recipe_id, n, base, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 4, 1, '{"to":"x"}')$$, 'edits_check');
select gh_test.raises('変えた点には「どう変えた」が要る', $$insert into gohan_versions (recipe_id, n, base, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 4, 1, '[{"item":"塩"}]')$$, 'edits_check');
select gh_test.raises('材料は30文字まで', format($$insert into gohan_versions (recipe_id, n, base, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 4, 1, %L)$$, json_build_array(json_build_object('item', repeat('あ', 31), 'to', 'x'))), 'edits_check');
select gh_test.raises('版は直せない', $$update gohan_versions set change = 'x'$$, 'permission denied');
select gh_test.eq('v2 を定番にできる', gh_test.count($$update gohan_recipes set best_version = 2 where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_outsider
select gh_test.raises('別の家族の人は、家族Aのレシピに版を足せない', $$insert into gohan_versions (recipe_id, n, base) values ('bbbbbbbb-0000-0000-0000-000000000001', 9, 1)$$, 'row-level security');
select gh_test.eq('別の家族の人から、家族Aの版は見えない', gh_test.count('select * from gohan_versions'), 0::bigint);

-- =====================================================================
-- 4. 記録と取り消し
-- =====================================================================
:as_dad
select gh_test.eq('パパは、ママのレシピに記録できる(評価と反応)',
  gh_test.count(format($$insert into gohan_logs (id, recipe_id, version, made_on, ratings, reactions) values
    ('eeeeeeee-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 3, '2026-12-05', %L, %L) returning 1$$,
    json_build_object(:dad, 'meh'), json_build_object(:hana, 'some'))), 1::bigint);
select gh_test.raises('評価は again / ok / meh だけ', format($$insert into gohan_logs (recipe_id, version, made_on, ratings) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '2026-12-05', %L)$$, json_build_object(:dad, 'good')), 'ratings_check');
select gh_test.raises('評価のキーは利用者の id', $$insert into gohan_logs (recipe_id, version, made_on, ratings) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '2026-12-05', '{"パパ":"again"}')$$, 'ratings_check');
select gh_test.raises('反応は all / some / none だけ', format($$insert into gohan_logs (recipe_id, version, made_on, reactions) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '2026-12-05', %L)$$, json_build_object(:hana, 'yes')), 'reactions_check');
select gh_test.raises('無い版では記録できない', $$insert into gohan_logs (recipe_id, version, made_on) values ('bbbbbbbb-0000-0000-0000-000000000001', 9, '2026-12-05')$$, 'foreign key');
select gh_test.raises('ほかの人の名前では記録できない', format($$insert into gohan_logs (recipe_id, version, made_on, created_by) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '2026-12-05', %L)$$, :mom), 'row-level security');
select gh_test.raises('記録は直せない(取り消して記録し直す)', $$update gohan_logs set made_on = '2026-12-01'$$, 'permission denied');
select gh_test.raises('記録がある版は消せない', $$delete from gohan_versions where recipe_id = 'bbbbbbbb-0000-0000-0000-000000000001' and n = 3$$, 'foreign key');
:as_mom
select gh_test.eq('ママは、パパの記録を取り消せる(家族の誰でも)', gh_test.count($$delete from gohan_logs where id = 'eeeeeeee-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select gh_test.eq('記録が無くなった版は消せる', gh_test.count($$delete from gohan_versions where recipe_id = 'bbbbbbbb-0000-0000-0000-000000000001' and n = 3 returning 1$$), 1::bigint);
select gh_test.ok('v3 を足し直す', $$insert into gohan_versions (recipe_id, n, base, edits) values ('bbbbbbbb-0000-0000-0000-000000000001', 3, 2, '[{"item":"塩","to":"少なめ"}]')$$);
select gh_test.ok('v3 を定番にする', $$update gohan_recipes set best_version = 3 where id = 'bbbbbbbb-0000-0000-0000-000000000001'$$);
select gh_test.eq('定番の版を消せる', gh_test.count($$delete from gohan_versions where recipe_id = 'bbbbbbbb-0000-0000-0000-000000000001' and n = 3 returning 1$$), 1::bigint);
select gh_test.eq('定番の版を消すと、元の版(v2)が定番に戻る', (select best_version from gohan_recipes where id = :R1), 2);
select gh_test.denied('v1 は消せない', $$delete from gohan_versions where recipe_id = 'bbbbbbbb-0000-0000-0000-000000000001' and n = 1 returning 1$$);
:as_outsider
select gh_test.eq('別の家族の人から、家族Aの記録は見えない', gh_test.count('select * from gohan_logs'), 0::bigint);
select gh_test.raises('別の家族の人は、家族Aのレシピに記録できない', $$insert into gohan_logs (recipe_id, version, made_on) values ('bbbbbbbb-0000-0000-0000-000000000001', 1, '2026-12-05')$$, 'row-level security');

-- =====================================================================
-- 5. スクショ・写真(行と Storage)
-- =====================================================================
:as_mom
select gh_test.ok('ママは、自分のフォルダへ写真を送れる',
  $$insert into storage.objects (bucket_id, name) values
    ('gohan-photos', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg'),
    ('gohan-photos', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/eeeeeeee-0000-0000-0000-000000000002.jpg'),
    ('gohan-photos', '11111111-1111-1111-1111-111111111111/unused.jpg')$$);
select gh_test.raises('ほかの人のフォルダへは送れない', $$insert into storage.objects (bucket_id, name) values ('gohan-photos', '22222222-2222-2222-2222-222222222222/x.jpg')$$, 'row-level security');
select gh_test.ok('スクショの行を作れる',
  $$insert into gohan_shots (id, recipe_id, image_path, width, height) values ('dddddddd-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg', 1200, 1600)$$);
select gh_test.raises('スクショの置き場所は「自分の id/レシピの id/スクショの id.jpg」に限る',
  $$insert into gohan_shots (recipe_id, image_path, width, height) values ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222/x.jpg', 10, 10)$$, 'gohan_shots_owner_check');
select gh_test.ok('写真つきで記録できる',
  $$insert into gohan_logs (id, recipe_id, version, made_on, photo_path) values ('eeeeeeee-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001', 2, '2026-12-06',
    '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/eeeeeeee-0000-0000-0000-000000000002.jpg')$$);
select gh_test.raises('記録の写真の置き場所も決まった形だけ',
  $$insert into gohan_logs (recipe_id, version, made_on, photo_path) values ('bbbbbbbb-0000-0000-0000-000000000001', 2, '2026-12-06', '11111111-1111-1111-1111-111111111111/unused.jpg')$$, 'gohan_logs_photo_owner_check');
:as_postgres
insert into gohan_shots (recipe_id, image_path, width, height, created_by)
  select :R1, '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/' || gen_random_uuid() || '.jpg', 10, 10, null from generate_series(1, 9);
select gh_test.raises('スクショは1品10枚まで',
  $$insert into gohan_shots (recipe_id, image_path, width, height, created_by) values ('bbbbbbbb-0000-0000-0000-000000000001', 'x', 10, 10, null)$$, 'gohan_shot_limit');
delete from gohan_shots where created_by is null;
:as_dad
select gh_test.eq('パパには、ママが送った写真のうち、使われているものが見える', gh_test.count($$select * from storage.objects where bucket_id = 'gohan-photos'$$), 2::bigint);
select gh_test.denied('パパは、ママのフォルダの使われていない写真を消せない', $$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$);
:as_mom
select gh_test.eq('ママは、自分の使われていない写真を消せる(保存に失敗したときの後始末)',
  gh_test.count($$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$), 1::bigint);
:as_outsider
select gh_test.eq('別の家族の人には、家族Aの写真は見えない', gh_test.count($$select * from storage.objects where bucket_id = 'gohan-photos'$$), 0::bigint);
select gh_test.eq('別の家族の人には、家族Aのスクショの行は見えない', gh_test.count('select * from gohan_shots'), 0::bigint);
:as_anon
select gh_test.eq('未ログインでは、写真は見えない', gh_test.count($$select * from storage.objects where bucket_id = 'gohan-photos'$$), 0::bigint);

-- =====================================================================
-- 6. 家族を抜けたとき・退会・レシピの削除
-- =====================================================================
:as_dad
select gh_test.eq('パパが家族を抜ける', gh_test.count('delete from group_members where user_id = auth.uid() returning 1'), 1::bigint);
:as_postgres
select gh_test.eq('パパのレシピは、最も早く参加したママへ移る', (select count(*) from gohan_recipes where created_by = '11111111-1111-1111-1111-111111111111'), 3::bigint);
select gh_test.eq('ママがすでに持っている、はじめの料理の印は外れて重ならない',
  (select count(*) from gohan_recipes where created_by = '11111111-1111-1111-1111-111111111111' and builtin_key = 'nikujaga'), 1::bigint);
:as_dad
select gh_test.eq('抜けたパパからは、家族のレシピは見えなくなる', gh_test.count('select * from gohan_recipes'), 0::bigint);
:as_mom
select gh_test.eq('ママは、レシピを消せる(版・記録・スクショも一緒に消える)', gh_test.count($$delete from gohan_recipes where id = 'bbbbbbbb-0000-0000-0000-000000000004' returning 1$$), 1::bigint);
select gh_test.eq('記録とスクショのあるレシピも消せる', gh_test.count($$delete from gohan_recipes where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_postgres
select gh_test.eq('消したレシピの版・記録・スクショは残らない',
  (select count(*) from gohan_versions where recipe_id in (:R1, :R4)) + (select count(*) from gohan_logs) + (select count(*) from gohan_shots), 0::bigint);
select gh_test.eq('レシピを消すと、スクショと記録の写真が消す予定に入る(#492)',
  (select array_agg(path order by path) from storage_cleanup_queue
   where bucket = 'gohan-photos' and path in (
     '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg',
     '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/eeeeeeee-0000-0000-0000-000000000002.jpg')),
  array['11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg',
        '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/eeeeeeee-0000-0000-0000-000000000002.jpg']);
:as_mom
select gh_test.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select gh_test.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('gohan-photos', 'x.jpg')$$, 'permission denied');
:as_anon
select gh_test.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
:as_postgres
delete from auth.users where id = :solo;
select gh_test.eq('ひとりで使っていた人が退会すると、レシピも消える', (select count(*) from gohan_recipes where id = :R3), 0::bigint);
delete from auth.users where id = :mom;
select gh_test.eq('家族のいる人が退会すると、そのレシピは残るおばあちゃんへ移る', (select count(*) from gohan_recipes where created_by = '55555555-5555-5555-5555-555555555555'), 1::bigint);
select gh_test.eq('退会した人の呼び名は消える', (select count(*) from gohan_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);

\o
\echo 'gohan RLS tests: all passed'
rollback;
