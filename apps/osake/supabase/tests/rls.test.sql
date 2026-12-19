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
-- 関数の実行権限・search_path(共通表の正とこのアプリの schema.sql を合わせて。#495・#496)
-- =====================================================================
:as_postgres
select osake_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select osake_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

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
-- 3. お酒(osake_drinks)
-- =====================================================================
-- A: ママだけのお酒 / B: ママが家族にも見せるお酒 / C: ママの別のお酒(退会のときの確認用)
:as_mom
select osake_t.eq('ママは、自分だけのお酒を登録できる', osake_t.count($$insert into osake_drinks (id, kind, name, origin_country, origin_pref) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'sake', '港町', '392', '28') returning 1$$), 1::bigint);
select osake_t.eq('ママは、家族にも見せるお酒を登録できる', osake_t.count($$insert into osake_drinks (id, kind, name, wine_color, origin_country, shared) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 'wine', '丘の赤', 'red', '250', true) returning 1$$), 1::bigint);
select osake_t.eq('スコットランド(sct)も産地の国にできる', osake_t.count($$insert into osake_drinks (id, kind, name, origin_country, origin_region) values ('cccccccc-0000-0000-0000-0000000000c1', 'spirits', '島の一杯', 'sct', 'アイラ') returning 1$$), 1::bigint);
select osake_t.eq('登録者は、既定で自分になる', (select created_by from osake_drinks where id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), '11111111-1111-1111-1111-111111111111'::uuid);
select osake_t.eq('共有の既定は「自分だけ」', (select shared from osake_drinks where id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), false);
select osake_t.raises('ほかの人の名前でお酒は登録できない', $$insert into osake_drinks (created_by, kind, name) values ('22222222-2222-2222-2222-222222222222', 'beer', 'x')$$, 'row-level security');
select osake_t.raises('種類は4つだけ', $$insert into osake_drinks (kind, name) values ('juice', 'x')$$, 'osake_drinks_kind_check');
select osake_t.raises('名前は空にできない', $$insert into osake_drinks (kind, name) values ('beer', '  ')$$, 'osake_drinks_name_check');
select osake_t.raises('名前は80文字まで', $$insert into osake_drinks (kind, name) values ('beer', repeat('あ', 81))$$, 'osake_drinks_name_check');
select osake_t.raises('ワインの色は、ワイン以外には付けられない', $$insert into osake_drinks (kind, name, wine_color) values ('beer', 'x', 'red')$$, 'osake_drinks_wine_color_only_wine');
select osake_t.raises('都道府県は、日本以外には付けられない', $$insert into osake_drinks (kind, name, origin_country, origin_pref) values ('wine', 'x', '250', '13')$$, 'osake_drinks_pref_only_japan');
select osake_t.raises('都道府県は01〜47だけ', $$insert into osake_drinks (kind, name, origin_country, origin_pref) values ('sake', 'x', '392', '48')$$, 'osake_drinks_origin_pref_check');
select osake_t.raises('国の形が違うものは入れられない', $$insert into osake_drinks (kind, name, origin_country) values ('sake', 'x', 'JP')$$, 'osake_drinks_origin_country_check');

:as_dad
select osake_t.eq('パパには、家族に見せているBだけが見える', (select array_agg(id::text order by id) from osake_drinks), array['bbbbbbbb-0000-0000-0000-0000000000b1']);
:as_gma
select osake_t.eq('おばあちゃんにも、Bだけが見える', osake_t.count('select * from osake_drinks'), 1::bigint);
:as_outsider
select osake_t.eq('別の家族の人には、ママのお酒は見えない(共有していても)', osake_t.count('select * from osake_drinks'), 0::bigint);
:as_solo
select osake_t.eq('グループに属さない人にも、見えない', osake_t.count('select * from osake_drinks'), 0::bigint);
:as_anon
select osake_t.denied('未ログインは、お酒を読めない', 'select 1 from osake_drinks');
select osake_t.denied('未ログインは、お酒を登録できない', $$insert into osake_drinks (kind, name) values ('beer', 'x') returning 1$$);

-- 共有されたお酒でも、家族は直せない・共有を切り替えられない・消せない。
:as_dad
select osake_t.denied('パパは、ママのお酒の名前を直せない', $$update osake_drinks set name = 'x' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);
select osake_t.denied('パパは、ママのお酒の共有を切り替えられない', $$update osake_drinks set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);
select osake_t.denied('パパは、ママのお酒を消せない', $$delete from osake_drinks where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$);

-- 共有の切り替えは、登録した本人だけ。切り替えると、家族から見えなくなる(戻すと見える)。
:as_mom
select osake_t.eq('ママは、共有を「自分だけ」に戻せる', osake_t.count($$update osake_drinks set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_dad
select osake_t.eq('共有をやめると、パパからは見えなくなる', osake_t.count('select * from osake_drinks'), 0::bigint);
:as_mom
select osake_t.eq('ママは、また家族にも見せられる', osake_t.count($$update osake_drinks set shared = true where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
select osake_t.eq('ママは、名前を直せる', osake_t.count($$update osake_drinks set name = '丘の赤 2022' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
select osake_t.raises('登録した人は書き換えられない', $$update osake_drinks set created_by = '22222222-2222-2222-2222-222222222222'$$, 'permission denied');
select osake_t.raises('作った日は書き換えられない', $$update osake_drinks set created_at = now()$$, 'permission denied');

:as_dad
select osake_t.eq('パパも、自分のお酒を登録できる', osake_t.count($$insert into osake_drinks (id, kind, name) values ('dddddddd-0000-0000-0000-0000000000d1', 'beer', '黒い泡') returning 1$$), 1::bigint);
:as_mom
select osake_t.eq('パパが登録した自分だけのお酒は、ママに見えない', osake_t.count($$select * from osake_drinks where id = 'dddddddd-0000-0000-0000-0000000000d1'$$), 0::bigint);

-- =====================================================================
-- 4. 記録(osake_tastings)
-- =====================================================================
-- パパが、ママの共有したBに、自分の記録を足す。ママの自分だけのAには足せない。
:as_dad
select osake_t.eq('パパは、共有されたお酒に自分の記録を足せる', osake_t.count($$insert into osake_tastings (id, drink_id, tasted_on, rating, body, axis) values ('dd000000-0000-0000-0000-0000000000e1', 'bbbbbbbb-0000-0000-0000-0000000000b1', '2026-12-01', 3, 2, 4) returning 1$$), 1::bigint);
select osake_t.raises('パパは、ママだけのお酒には記録を足せない', $$insert into osake_tastings (drink_id, rating, body, axis) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 1, 3, 3)$$, 'row-level security');
select osake_t.raises('ほかの人の名前で記録は足せない', $$insert into osake_tastings (drink_id, created_by, rating, body, axis) values ('bbbbbbbb-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 1, 3, 3)$$, 'row-level security');
select osake_t.eq('パパは、自分のお酒にも記録を足せる', osake_t.count($$insert into osake_tastings (drink_id, rating, body, axis, cups, scene, memo) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 4, 5, 2, 'out', '苦い') returning 1$$), 1::bigint);
select osake_t.eq('記録の既定は「1杯・家」', (select cups::text || scene from osake_tastings where id = 'dd000000-0000-0000-0000-0000000000e1'), '1home');
select osake_t.raises('どうだった?は1〜3', $$insert into osake_tastings (drink_id, rating, body, axis) values ('dddddddd-0000-0000-0000-0000000000d1', 4, 3, 3)$$, 'osake_tastings_rating_check');
select osake_t.raises('飲みごたえは1〜5', $$insert into osake_tastings (drink_id, rating, body, axis) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 6, 3)$$, 'osake_tastings_body_check');
select osake_t.raises('味は1〜5', $$insert into osake_tastings (drink_id, rating, body, axis) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 3, 0)$$, 'osake_tastings_axis_check');
select osake_t.raises('杯数は1〜3', $$insert into osake_tastings (drink_id, rating, body, axis, cups) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 3, 3, 4)$$, 'osake_tastings_cups_check');
select osake_t.raises('どこでは4つだけ', $$insert into osake_tastings (drink_id, rating, body, axis, scene) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 3, 3, 'bar')$$, 'osake_tastings_scene_check');
select osake_t.raises('ひとことは500文字まで', $$insert into osake_tastings (drink_id, rating, body, axis, memo) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 3, 3, repeat('あ', 501))$$, 'osake_tastings_memo_check');
select osake_t.raises('写真のパスは、自分のフォルダ/お酒/記録.jpg でなければならない', $$insert into osake_tastings (drink_id, rating, body, axis, photo_path) values ('dddddddd-0000-0000-0000-0000000000d1', 1, 3, 3, 'x/y.jpg')$$, 'osake_tastings_photo_owner_check');

-- ママも、同じお酒Bに自分の記録を足す。評価は人ごと(平均も上書きもしない)。
:as_mom
select osake_t.eq('ママは、自分のお酒に記録を足せる', osake_t.count($$insert into osake_tastings (id, drink_id, tasted_on, rating, body, axis) values ('11000000-0000-0000-0000-0000000000e2', 'bbbbbbbb-0000-0000-0000-0000000000b1', '2026-12-02', 1, 4, 3) returning 1$$), 1::bigint);
select osake_t.eq('ママには、Bの記録が2つ(自分とパパ)見える', osake_t.count($$select * from osake_tastings where drink_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 2::bigint);
select osake_t.eq('パパの評価はそのまま(3)', (select rating::int from osake_tastings where id = 'dd000000-0000-0000-0000-0000000000e1'), 3);
select osake_t.denied('ママは、パパの記録を直せない', $$update osake_tastings set rating = 1 where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$);
select osake_t.denied('ママは、パパの記録を消せない', $$delete from osake_tastings where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$);
select osake_t.eq('ママは、自分の記録を直せる', osake_t.count($$update osake_tastings set memo = 'よく冷やして' where id = '11000000-0000-0000-0000-0000000000e2' returning 1$$), 1::bigint);
select osake_t.raises('記録を、別のお酒へ付け替えられない', $$update osake_tastings set drink_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' where id = '11000000-0000-0000-0000-0000000000e2'$$, 'permission denied');
select osake_t.raises('記録した人は書き換えられない', $$update osake_tastings set created_by = '22222222-2222-2222-2222-222222222222' where id = '11000000-0000-0000-0000-0000000000e2'$$, 'permission denied');
select osake_t.eq('ママには、パパの自分だけのお酒の記録は見えない', osake_t.count($$select * from osake_tastings where drink_id = 'dddddddd-0000-0000-0000-0000000000d1'$$), 0::bigint);

:as_dad
select osake_t.eq('パパには、Bの記録が2つ(自分とママ)見える', osake_t.count($$select * from osake_tastings where drink_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 2::bigint);
select osake_t.eq('パパは、自分の記録を直せる', osake_t.count($$update osake_tastings set rating = 2 where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$), 1::bigint);
:as_gma
select osake_t.eq('おばあちゃんにも、Bの記録が見える', osake_t.count('select * from osake_tastings'), 2::bigint);
:as_outsider
select osake_t.eq('別の家族の人には、記録が見えない', osake_t.count('select * from osake_tastings'), 0::bigint);
select osake_t.raises('別の家族の人は、共有されたお酒にも記録を足せない', $$insert into osake_tastings (drink_id, rating, body, axis) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 1, 3, 3)$$, 'row-level security');
:as_solo
select osake_t.eq('グループに属さない人にも、記録は見えない', osake_t.count('select * from osake_tastings'), 0::bigint);
:as_anon
select osake_t.denied('未ログインは、記録を読めない', 'select 1 from osake_tastings');

-- 共有をやめると、そのお酒の記録は家族から見えなくなる(足した家族の記録も)。
:as_mom
select osake_t.eq('(共有をやめる)', osake_t.count($$update osake_drinks set shared = false where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_dad
select osake_t.eq('共有をやめると、パパにはBの記録が見えなくなる', osake_t.count($$select * from osake_tastings where drink_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'$$), 0::bigint);
select osake_t.raises('共有をやめたお酒には、記録を足せない', $$insert into osake_tastings (drink_id, rating, body, axis) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 1, 3, 3)$$, 'row-level security');
:as_mom
select osake_t.eq('(また共有する)', osake_t.count($$update osake_drinks set shared = true where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);

-- =====================================================================
-- 5. ラベルの写真(Storage: osake-labels)
-- =====================================================================
:as_postgres
select osake_t.eq('写真のバケットは非公開', (select public from storage.buckets where id = 'osake-labels'), false);

:as_mom
select osake_t.eq('ママは、自分のフォルダへ写真を送れる', osake_t.count($$insert into storage.objects (bucket_id, name) values
  ('osake-labels', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e3.jpg'),
  ('osake-labels', '11111111-1111-1111-1111-111111111111/unused.jpg') returning 1$$), 2::bigint);
select osake_t.raises('ほかの人のフォルダへは送れない', $$insert into storage.objects (bucket_id, name) values ('osake-labels', '22222222-2222-2222-2222-222222222222/x.jpg')$$, 'row-level security');
select osake_t.eq('ママは、写真つきの記録を足せる', osake_t.count($$insert into osake_tastings (id, drink_id, rating, body, axis, photo_path) values ('11000000-0000-0000-0000-0000000000e3', 'bbbbbbbb-0000-0000-0000-0000000000b1', 2, 3, 3, '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e3.jpg') returning 1$$), 1::bigint);
select osake_t.eq('ママには、自分の写真が2つ(使用中と後始末待ち)見える', osake_t.count($$select * from storage.objects where bucket_id = 'osake-labels'$$), 2::bigint);

:as_dad
select osake_t.eq('パパには、記録が見える写真だけが見える(使われていない写真は見えない)', osake_t.count($$select * from storage.objects where bucket_id = 'osake-labels'$$), 1::bigint);
select osake_t.raises('パパは、ママのフォルダへは送れない', $$insert into storage.objects (bucket_id, name) values ('osake-labels', '11111111-1111-1111-1111-111111111111/dad.jpg')$$, 'row-level security');
select osake_t.denied('パパは、ママの写真を消せない', $$delete from storage.objects where name like '11111111-%' returning 1$$);
:as_outsider
select osake_t.eq('別の家族の人には、写真は見えない', osake_t.count($$select * from storage.objects where bucket_id = 'osake-labels'$$), 0::bigint);
:as_anon
select osake_t.eq('未ログインでは、写真は見えない', osake_t.count($$select * from storage.objects where bucket_id = 'osake-labels'$$), 0::bigint);

:as_mom
select osake_t.eq('ママは、使われていない自分の写真を消せる', osake_t.count($$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$), 1::bigint);

-- パパも、共有されたBの自分の記録に写真を付ける(パパのフォルダ。ママは消せない)。
:as_dad
select osake_t.eq('(パパが、自分のフォルダへ写真を送る)', osake_t.count($$insert into storage.objects (bucket_id, name) values ('osake-labels', '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1.jpg') returning 1$$), 1::bigint);
select osake_t.eq('パパは、自分の記録に写真を付けられる', osake_t.count($$update osake_tastings set photo_path = '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1.jpg' where id = 'dd000000-0000-0000-0000-0000000000e1' returning 1$$), 1::bigint);
:as_postgres
select osake_t.eq('写真を付けただけでは、消す予定には入らない(#492)', (select count(*) from storage_cleanup_queue), 0::bigint);
:as_mom

-- =====================================================================
-- 6. お酒を消す
-- =====================================================================
select osake_t.eq('ママは、自分のお酒を消せる(Cは記録なし)', osake_t.count($$delete from osake_drinks where id = 'cccccccc-0000-0000-0000-0000000000c1' returning 1$$), 1::bigint);
select osake_t.eq('お酒を消すと、そのお酒の記録も(パパの分も)消える', osake_t.count($$delete from osake_drinks where id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1$$), 1::bigint);
:as_postgres
select osake_t.eq('Bの記録は残っていない', (select count(*) from osake_tastings where drink_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'), 0::bigint);
select osake_t.eq('お酒を消すと、記録の写真が(パパが付けた写真も)消す予定に入る(#492)',
  (select array_agg(bucket || ':' || path order by path) from storage_cleanup_queue),
  array['osake-labels:11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-0000000000b1/11000000-0000-0000-0000-0000000000e3.jpg',
        'osake-labels:22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-0000000000b1/dd000000-0000-0000-0000-0000000000e1.jpg']);
delete from storage_cleanup_queue;
:as_dad
select osake_t.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select osake_t.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('osake-labels', 'x.jpg')$$, 'permission denied');
:as_anon
select osake_t.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');

-- =====================================================================
-- 7. 退会
-- =====================================================================
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select osake_t.eq('退会した人の呼び名は消える', (select count(*) from osake_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select osake_t.eq('退会した人のお酒は消える', (select count(*) from osake_drinks where created_by = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select osake_t.eq('退会した人の記録は消える', (select count(*) from osake_tastings where created_by = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select osake_t.eq('ほかの人のお酒と記録は残る', (select count(*) from osake_drinks) * 10 + (select count(*) from osake_tastings), 11::bigint);

-- =====================================================================
-- 退会のときの引き継ぎ(osake_handover_on_account_delete)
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
insert into osake_drinks (id, created_by, kind, name, shared) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', 'sake', 'お酒1', true),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000001', 'sake', 'お酒2', true),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', 'sake', 'お酒3', true);
insert into osake_tastings (drink_id, created_by, rating, body, axis, created_at) values
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000001', 1, 3, 3, '2026-01-01'),
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000003', 1, 3, 3, '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-000000000002', 1, 3, 3, '2026-01-03'),
  ('a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-000000000003', 1, 3, 3, '2026-01-02'),
  ('a1000000-0000-0000-0000-0000000000b3', 'a1000000-0000-0000-0000-000000000001', 1, 3, 3, '2026-01-01');
select osake_t.eq('利用者は引き継ぎの関数を呼べない', has_function_privilege('authenticated', 'osake_handover_on_account_delete(uuid)', 'execute'), false);
select osake_t.eq('未ログインも引き継ぎの関数を呼べない', has_function_privilege('anon', 'osake_handover_on_account_delete(uuid)', 'execute'), false);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000002';
select osake_t.eq('家族から抜けるだけでは移らない', (select count(*) from osake_drinks where created_by = 'a1000000-0000-0000-0000-000000000001'), 3::bigint);
insert into group_members (group_id, user_id) values
  ('a1000000-0000-0000-0000-0000000000aa', 'a1000000-0000-0000-0000-000000000002');
select osake_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select osake_handover_on_account_delete('a1000000-0000-0000-0000-000000000001');
select osake_t.eq('家族の記録があるものは家族へ移る(先に記録した元家族より、いまの家族が優先)', (select created_by from osake_drinks where id = 'a1000000-0000-0000-0000-0000000000b1'), 'a1000000-0000-0000-0000-000000000002'::uuid);
select osake_t.eq('元家族の記録だけがあるものは、その人へ移る', (select created_by from osake_drinks where id = 'a1000000-0000-0000-0000-0000000000b2'), 'a1000000-0000-0000-0000-000000000003'::uuid);
select osake_t.eq('本人の記録しか無いものは移らない', (select created_by from osake_drinks where id = 'a1000000-0000-0000-0000-0000000000b3'), 'a1000000-0000-0000-0000-000000000001'::uuid);
delete from group_members where user_id = 'a1000000-0000-0000-0000-000000000001';
delete from auth.users where id = 'a1000000-0000-0000-0000-000000000001';
select osake_t.eq('退会のあとも、ほかの人の記録はすべて残る', (select count(*) from osake_tastings where drink_id in ('a1000000-0000-0000-0000-0000000000b1', 'a1000000-0000-0000-0000-0000000000b2', 'a1000000-0000-0000-0000-0000000000b3')), 3::bigint);
select osake_t.eq('本人の記録しか無かったものは、退会で消える', (select count(*) from osake_drinks where id = 'a1000000-0000-0000-0000-0000000000b3'), 0::bigint);

\o
\echo 'osake RLS tests: all passed'
rollback;
