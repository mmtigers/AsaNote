-- かでんノートの権限(RLS・列の権限・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-kaden.yml)。いえノートの supabase/tests/rls.test.sql と同じ書き方。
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
create schema kaden_t;
grant usage on schema kaden_t to anon, authenticated;

create function kaden_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function kaden_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

create function kaden_t.raises(label text, sql text, pattern text) returns void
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
create function kaden_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := kaden_t.count(sql);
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
select kaden_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select kaden_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

\set H1 '''aaaaaaaa-0000-0000-0000-000000000001'''
\set H2 '''aaaaaaaa-0000-0000-0000-000000000002'''
\set H3 '''aaaaaaaa-0000-0000-0000-000000000003'''
\set A1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set A2 '''bbbbbbbb-0000-0000-0000-000000000002'''
\set A3 '''bbbbbbbb-0000-0000-0000-000000000003'''
\set E1 '''cccccccc-0000-0000-0000-000000000001'''
\set E2 '''cccccccc-0000-0000-0000-000000000002'''
\set E3 '''cccccccc-0000-0000-0000-000000000003'''
\set E1_s 'cccccccc-0000-0000-0000-000000000001'
\set E2_s 'cccccccc-0000-0000-0000-000000000002'
\set P1_s 'dddddddd-0000-0000-0000-000000000001'
\set P2_s 'dddddddd-0000-0000-0000-000000000002'
\set P3_s 'dddddddd-0000-0000-0000-000000000003'
\set P4_s 'dddddddd-0000-0000-0000-000000000004'
\set H1_s 'aaaaaaaa-0000-0000-0000-000000000001'
\set mom_s '11111111-1111-1111-1111-111111111111'
\set dad_s '22222222-2222-2222-2222-222222222222'
\set outsider_s '44444444-4444-4444-4444-444444444444'

-- =====================================================================
-- 1. 家
-- =====================================================================
:as_mom
select kaden_t.eq('ママは、家を作れる', kaden_t.count(format($$insert into kaden_homes (id, name, president) values (%L, '山田家', '山田') returning 1$$, :H1)), 1::bigint);
select kaden_t.raises('ほかの人の名前では作れない', format($$insert into kaden_homes (created_by, name, president) values (%L, 'x', 'x')$$, :dad), 'row-level security');
select kaden_t.raises('家族の人数は1〜8', $$insert into kaden_homes (name, president, family) values ('x', 'x', 9)$$, 'family_check');
select kaden_t.raises('名前が空白だけは作れない', $$insert into kaden_homes (name, president) values ('  ', 'x')$$, 'name_check');
select kaden_t.raises('作った人は書き換えられない(列の権限)', format($$update kaden_homes set created_by = %L$$, :dad), 'permission denied');
:as_dad
select kaden_t.eq('パパは、同じ家族のママの家を見られる', kaden_t.count('select * from kaden_homes'), 1::bigint);
select kaden_t.eq('パパは、家族の人数と時給を直せる', kaden_t.count($$update kaden_homes set family = 5, wage = 1200 returning 1$$), 1::bigint);
:as_outsider
select kaden_t.eq('別の家族の人から、家は見えない', kaden_t.count('select * from kaden_homes'), 0::bigint);
select kaden_t.denied('別の家族の人は、家を直せない', $$update kaden_homes set name = 'x' returning 1$$);
select kaden_t.denied('別の家族の人は、家を消せない', $$delete from kaden_homes returning 1$$);
select kaden_t.eq('別の家族の人は、自分の家を作れる', kaden_t.count(format($$insert into kaden_homes (id, name, president) values (%L, '佐藤家', '佐藤') returning 1$$, :H2)), 1::bigint);
:as_anon
select kaden_t.eq('未ログインから、家は見えない', kaden_t.count('select * from kaden_homes'), 0::bigint);
select kaden_t.raises('未ログインは家を作れない', $$insert into kaden_homes (name, president) values ('x', 'x')$$, 'row-level security|permission denied|null value');

-- =====================================================================
-- 2. 家電
-- =====================================================================
:as_mom
select kaden_t.eq('ママは、家電を足せる', kaden_t.count(format($$insert into kaden_appliances (id, home_id, no, kind, name, maker, model, year, room) values (%L, %L, 1, 'fridge', null, null, null, 2019, 'kitchen'), (%L, %L, 2, 'washer', '洗濯機', '○○社', 'XX-1234', 2018, 'bath') returning 1$$, :A1, :H1, :A2, :H1)), 2::bigint);
select kaden_t.raises('別の家族の家には家電を足せない(RLS)', format($$insert into kaden_appliances (home_id, no, kind, year, room) values (%L, 3, 'tv', 2020, 'living')$$, :H2), 'row-level security');
select kaden_t.raises('場所はきまったものだけ', format($$insert into kaden_appliances (home_id, no, kind, year, room) values (%L, 3, 'tv', 2020, 'garage')$$, :H1), 'room_check');
select kaden_t.raises('呼び名は20字まで', format($$insert into kaden_appliances (home_id, no, kind, name, year, room) values (%L, 3, 'tv', %L, 2020, 'living')$$, :H1, repeat('あ', 21)), 'name_check');
select kaden_t.raises('型番は40字まで', format($$insert into kaden_appliances (home_id, no, kind, model, year, room) values (%L, 3, 'tv', %L, 2020, 'living')$$, :H1, repeat('x', 41)), 'model_check');
:as_dad
select kaden_t.eq('パパは、呼び名・メーカー・型番を直せる', kaden_t.count(format($$update kaden_appliances set name = 'リビングの冷蔵庫', maker = '△△社', model = 'R-1' where id = %L returning 1$$, :A1)), 1::bigint);
select kaden_t.raises('家電の家は付け替えられない(列の権限)', format($$update kaden_appliances set home_id = %L$$, :H2), 'permission denied');
select kaden_t.raises('家電の種類は直せない(列の権限)', $$update kaden_appliances set kind = 'tv'$$, 'permission denied');
:as_outsider
select kaden_t.eq('別の家族の人から、家電は見えない', kaden_t.count('select * from kaden_appliances'), 0::bigint);
select kaden_t.denied('別の家族の人は、家電を直せない', $$update kaden_appliances set year = 2000 returning 1$$);
select kaden_t.eq('別の家族の人は、自分の家に家電を足せる', kaden_t.count(format($$insert into kaden_appliances (id, home_id, no, kind, year, room) values (%L, %L, 1, 'tv', 2020, 'living') returning 1$$, :A3, :H2)), 1::bigint);

-- =====================================================================
-- 3. できごと
-- =====================================================================
:as_dad
select kaden_t.eq('パパは、「買った」を残せる(金額・お店・保証つき)', kaden_t.count(format($$insert into kaden_events (id, home_id, appliance_id, kind, date, amount, shop, warranty_until, memo) values (%L, %L, %L, 'bought', '2024-08-30', 98000, '○○電器', '2027-06-14', '新築のとき') returning 1$$, :E1, :H1, :A2)), 1::bigint);
select kaden_t.eq('パパは、「お手入れ」を残せる', kaden_t.count(format($$insert into kaden_events (id, home_id, appliance_id, kind, date, care_key) values (%L, %L, %L, 'care', '2026-12-01', 'tub') returning 1$$, :E2, :H1, :A2)), 1::bigint);
select kaden_t.raises('種類はきまったものだけ', format($$insert into kaden_events (home_id, appliance_id, kind, date) values (%L, %L, 'sold', '2026-12-01')$$, :H1, :A2), 'kind_check');
select kaden_t.raises('金額は、買った・直したのときだけ', format($$insert into kaden_events (home_id, appliance_id, kind, date, amount) values (%L, %L, 'care', '2026-12-01', 100)$$, :H1, :A2), 'amount_kind');
select kaden_t.raises('金額はマイナスにできない', format($$insert into kaden_events (home_id, appliance_id, kind, date, amount) values (%L, %L, 'repaired', '2026-12-01', -1)$$, :H1, :A2), 'amount_check');
select kaden_t.raises('お手入れの項目は、お手入れのときだけ', format($$insert into kaden_events (home_id, appliance_id, kind, date, care_key) values (%L, %L, 'bought', '2026-12-01', 'tub')$$, :H1, :A2), 'care_key_kind');
select kaden_t.raises('保証の期限は、買ったのときだけ', format($$insert into kaden_events (home_id, appliance_id, kind, date, warranty_until) values (%L, %L, 'repaired', '2026-12-01', '2027-01-01')$$, :H1, :A2), 'warranty_kind');
select kaden_t.raises('メモは500字まで', format($$insert into kaden_events (home_id, appliance_id, kind, date, memo) values (%L, %L, 'broke', '2026-12-01', %L)$$, :H1, :A2, repeat('あ', 501)), 'memo_check');
select kaden_t.raises('日付はおかしな値にできない', format($$insert into kaden_events (home_id, appliance_id, kind, date) values (%L, %L, 'broke', '1900-01-01')$$, :H1, :A2), 'date_check');
select kaden_t.raises('ほかの家の家電は指せない(外部キー)', format($$insert into kaden_events (home_id, appliance_id, kind, date) values (%L, %L, 'broke', '2026-12-01')$$, :H1, :A3), 'foreign key|row-level security');
select kaden_t.raises('ほかの人の名前ではできごとを残せない', format($$insert into kaden_events (home_id, appliance_id, kind, date, created_by) values (%L, %L, 'broke', '2026-12-01', %L)$$, :H1, :A2, :mom), 'row-level security');
:as_mom
select kaden_t.eq('ママは、パパが残したできごとが見える', kaden_t.count('select * from kaden_events'), 2::bigint);
select kaden_t.eq('ママは、パパが残したできごとの中身を直せる', kaden_t.count($$update kaden_events set memo = '直したメモ', amount = 98500, shop = '△△電器' where kind = 'bought' returning 1$$), 1::bigint);
select kaden_t.raises('できごとの種類は直せない(列の権限)', $$update kaden_events set kind = 'broke'$$, 'permission denied');
select kaden_t.raises('できごとの家電は付け替えられない(列の権限)', format($$update kaden_events set appliance_id = %L$$, :A1), 'permission denied');
select kaden_t.eq('ママは、「直した」を残せる(金額つき)', kaden_t.count(format($$insert into kaden_events (id, home_id, appliance_id, kind, date, amount, shop) values (%L, %L, %L, 'repaired', '2026-12-10', 3300, 'ホームセンター') returning 1$$, :E3, :H1, :A2)), 1::bigint);
select kaden_t.eq('ママは、できごとを消せる(家族のだれでも)', kaden_t.count(format($$delete from kaden_events where id = %L returning 1$$, :E3)), 1::bigint);
:as_outsider
select kaden_t.eq('別の家族の人から、できごとは見えない', kaden_t.count('select * from kaden_events'), 0::bigint);
select kaden_t.denied('別の家族の人は、できごとを直せない', $$update kaden_events set memo = 'x' returning 1$$);
select kaden_t.denied('別の家族の人は、できごとを消せない', $$delete from kaden_events returning 1$$);
select kaden_t.raises('別の家族の家には、できごとを残せない', format($$insert into kaden_events (home_id, appliance_id, kind, date) values (%L, %L, 'broke', '2026-12-01')$$, :H1, :A1), 'row-level security');
:as_anon
select kaden_t.eq('未ログインから、できごとは見えない', kaden_t.count('select * from kaden_events'), 0::bigint);

-- =====================================================================
-- 4. できごとの写真(行と Storage)
-- =====================================================================
:as_mom
select kaden_t.eq('ママは、自分のフォルダへ写真を送れる', kaden_t.count(format($$insert into storage.objects (bucket_id, name) values
  ('kaden-photos', %L), ('kaden-photos', %L), ('kaden-photos', %L), ('kaden-photos', %L), ('kaden-photos', %L) returning 1$$,
  :'mom_s' || '/' || :'E1_s' || '/' || :'P1_s' || '.jpg', :'mom_s' || '/' || :'E1_s' || '/' || :'P2_s' || '.jpg', :'mom_s' || '/' || :'E1_s' || '/' || :'P3_s' || '.jpg',
  :'mom_s' || '/' || :'E1_s' || '/' || :'P4_s' || '.jpg', :'mom_s' || '/unused.jpg')), 5::bigint);
select kaden_t.raises('ほかの人のフォルダへは送れない', format($$insert into storage.objects (bucket_id, name) values ('kaden-photos', %L)$$, :'dad_s' || '/x.jpg'), 'row-level security');
select kaden_t.eq('ママは、パパのできごとに写真を付けられる(3枚まで)', kaden_t.count(format($$insert into kaden_event_photos (id, home_id, event_id, path) values
  (%L, %L, %L, %L), (%L, %L, %L, %L), (%L, %L, %L, %L) returning 1$$,
  :'P1_s', :'H1_s', :'E1_s', :'mom_s' || '/' || :'E1_s' || '/' || :'P1_s' || '.jpg',
  :'P2_s', :'H1_s', :'E1_s', :'mom_s' || '/' || :'E1_s' || '/' || :'P2_s' || '.jpg',
  :'P3_s', :'H1_s', :'E1_s', :'mom_s' || '/' || :'E1_s' || '/' || :'P3_s' || '.jpg')), 3::bigint);
select kaden_t.raises('4枚目は付けられない', format($$insert into kaden_event_photos (id, home_id, event_id, path) values (%L, %L, %L, %L)$$, :'P4_s', :'H1_s', :'E1_s', :'mom_s' || '/' || :'E1_s' || '/' || :'P4_s' || '.jpg'), '3枚まで');
select kaden_t.raises('写真の置き場所は決まった形だけ', format($$insert into kaden_event_photos (home_id, event_id, path) values (%L, %L, 'x/y.jpg')$$, :'H1_s', :'E2_s'), 'path_shape');
select kaden_t.raises('写真の行は直せない', $$update kaden_event_photos set path = 'x'$$, 'permission denied');
:as_dad
select kaden_t.eq('パパには、ママが送った写真のうち、使われているものが見える', kaden_t.count($$select * from storage.objects where bucket_id = 'kaden-photos'$$), 3::bigint);
select kaden_t.eq('パパには、写真の行が3つ見える', kaden_t.count('select * from kaden_event_photos'), 3::bigint);
select kaden_t.denied('パパは、ママのフォルダの使われていない写真を消せない', format($$delete from storage.objects where name = %L returning 1$$, :'mom_s' || '/unused.jpg'));
:as_mom
select kaden_t.eq('ママは、自分の使われていない写真を消せる', kaden_t.count(format($$delete from storage.objects where name = %L returning 1$$, :'mom_s' || '/unused.jpg')), 1::bigint);
:as_outsider
select kaden_t.eq('別の家族の人には、家族Aの写真の実体は見えない', kaden_t.count($$select * from storage.objects where bucket_id = 'kaden-photos'$$), 0::bigint);
select kaden_t.eq('別の家族の人には、写真の行は見えない', kaden_t.count('select * from kaden_event_photos'), 0::bigint);
select kaden_t.raises('別の家族の人は、家族Aのできごとに写真を付けられない', format($$insert into kaden_event_photos (home_id, event_id, path) values (%L, %L, %L)$$, :'H1_s', :'E2_s', :'outsider_s' || '/' || :'E2_s' || '/' || '99999999-0000-0000-0000-000000000009.jpg'), 'row-level security|foreign key|path_shape');
:as_anon
select kaden_t.eq('未ログインでは、写真は見えない', kaden_t.count($$select * from storage.objects where bucket_id = 'kaden-photos'$$) + kaden_t.count('select * from kaden_event_photos'), 0::bigint);

-- =====================================================================
-- 5. 退会・家族を抜ける
-- =====================================================================
:as_postgres
insert into kaden_homes (id, created_by, name, president) values (:H3, :solo, '鈴木家', '鈴木');
delete from auth.users where id = :solo;
select kaden_t.eq('ひとりで使っていた人が退会すると、家も消える', (select count(*) from kaden_homes where id = :H3), 0::bigint);
delete from group_members where user_id = :mom;
select kaden_t.eq('ママが家族を抜けると、家は残るおばあちゃんへ移る', (select created_by::text from kaden_homes where id = :H1), '55555555-5555-5555-5555-555555555555');
select kaden_t.eq('家の家電・できごと・写真は残る', (select count(*) from kaden_appliances where home_id = :H1) + (select count(*) from kaden_events where home_id = :H1) + (select count(*) from kaden_event_photos where home_id = :H1), 7::bigint);
:as_mom
select kaden_t.eq('抜けたママからは、家は見えなくなる', kaden_t.count('select * from kaden_homes'), 0::bigint);
:as_dad
select kaden_t.eq('残ったパパからは、家が見え続ける', kaden_t.count('select * from kaden_homes'), 1::bigint);
:as_postgres
select kaden_t.eq('家が移っても、写真は消す予定に入らない(#492)', (select count(*) from storage_cleanup_queue), 0::bigint);
delete from kaden_homes where id = :H1;
select kaden_t.eq('家を消すと、家の下の行もすべて消える',
  (select count(*) from kaden_appliances where home_id = :H1) + (select count(*) from kaden_events where home_id = :H1)
  + (select count(*) from kaden_event_photos where home_id = :H1), 0::bigint);
-- 「記録をぜんぶ消す」・読み込みで家が消えると、写真の行は連鎖で消える。抜けたママのフォルダの写真は、残った家族の端末からは
-- 消せないので、消す予定に入れて Edge Function(cleanup-storage)が後で消す(#492)。
select kaden_t.eq('家を消すと、できごとの写真(家族を抜けた人が送ったものも)が消す予定に入る(#492)',
  (select array_agg(bucket || ':' || path order by path) from storage_cleanup_queue),
  (select array_agg('kaden-photos:' || :'mom_s' || '/' || :'E1_s' || '/' || p || '.jpg' order by p) from unnest(array[:'P1_s', :'P2_s', :'P3_s']) p));
:as_dad
select kaden_t.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select kaden_t.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('kaden-photos', 'x.jpg')$$, 'permission denied');
:as_anon
select kaden_t.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');

\o
\echo 'kaden RLS tests: all passed'
rollback;
