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

\set H1 '''aaaaaaaa-0000-0000-0000-000000000001'''
\set H2 '''aaaaaaaa-0000-0000-0000-000000000002'''
\set H3 '''aaaaaaaa-0000-0000-0000-000000000003'''
\set A1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set A2 '''bbbbbbbb-0000-0000-0000-000000000002'''
\set A3 '''bbbbbbbb-0000-0000-0000-000000000003'''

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
select kaden_t.eq('ママは、家電を足せる', kaden_t.count(format($$insert into kaden_appliances (id, home_id, no, kind, year, room) values (%L, %L, 1, 'fridge', 2019, 'kitchen'), (%L, %L, 2, 'washer', 2018, 'bath') returning 1$$, :A1, :H1, :A2, :H1)), 2::bigint);
select kaden_t.raises('別の家族の家には家電を足せない(RLS)', format($$insert into kaden_appliances (home_id, no, kind, year, room) values (%L, 3, 'tv', 2020, 'living')$$, :H2), 'row-level security');
select kaden_t.raises('場所はきまったものだけ', format($$insert into kaden_appliances (home_id, no, kind, year, room) values (%L, 3, 'tv', 2020, 'garage')$$, :H1), 'room_check');
select kaden_t.raises('修理中なら日付が要る', format($$update kaden_appliances set status = 'hospital' where id = %L$$, :A1), 'since_with_status');
:as_dad
select kaden_t.eq('パパは、家電を修理中にできる', kaden_t.count(format($$update kaden_appliances set status = 'hospital', since = '2026-12-01' where id = %L returning 1$$, :A1)), 1::bigint);
select kaden_t.raises('家電の家は付け替えられない(列の権限)', format($$update kaden_appliances set home_id = %L$$, :H2), 'permission denied');
select kaden_t.raises('家電の種類は直せない(列の権限)', $$update kaden_appliances set kind = 'tv'$$, 'permission denied');
:as_outsider
select kaden_t.eq('別の家族の人から、家電は見えない', kaden_t.count('select * from kaden_appliances'), 0::bigint);
select kaden_t.denied('別の家族の人は、家電を直せない', $$update kaden_appliances set year = 2000 returning 1$$);
select kaden_t.eq('別の家族の人は、自分の家に家電を足せる', kaden_t.count(format($$insert into kaden_appliances (id, home_id, no, kind, year, room) values (%L, %L, 1, 'tv', 2020, 'living') returning 1$$, :A3, :H2)), 1::bigint);

-- =====================================================================
-- 3. きろく・できごと・旅行・ありがとう・お手入れ
-- =====================================================================
:as_dad
select kaden_t.eq('パパは、きろくを足せる', kaden_t.count(format($$insert into kaden_reports (home_id, appliance_id, date, kind) values (%L, %L, '2026-12-04', 'extra') returning 1$$, :H1, :A2)), 1::bigint);
select kaden_t.eq('ひとことには種類が要る', kaden_t.count(format($$insert into kaden_reports (home_id, appliance_id, date, kind, tk) values (%L, %L, '2026-12-04', 'tattle', 'fridge_door') returning 1$$, :H1, :A1)), 1::bigint);
select kaden_t.raises('ひとこと以外に種類は付けない', format($$insert into kaden_reports (home_id, appliance_id, date, kind, tk) values (%L, %L, '2026-12-04', 'extra', 'x_y')$$, :H1, :A1), 'tk_with_kind');
select kaden_t.raises('ほかの家の家電は指せない(外部キー)', format($$insert into kaden_reports (home_id, appliance_id, date, kind) values (%L, %L, '2026-12-04', 'off')$$, :H1, :A3), 'foreign key|row-level security');
select kaden_t.raises('ほかの人の名前ではきろくできない', format($$insert into kaden_reports (home_id, appliance_id, date, kind, created_by) values (%L, %L, '2026-12-04', 'off', %L)$$, :H1, :A2, :mom), 'row-level security');
select kaden_t.raises('きろくは直せない(足すか消すだけ)', $$update kaden_reports set date = '2026-12-05'$$, 'permission denied');
select kaden_t.eq('パパは、できごとを起こせる', kaden_t.count(format($$insert into kaden_incidents (home_id, appliance_id, tpl, date) values (%L, %L, 'door', '2026-12-04') returning 1$$, :H1, :A1)), 1::bigint);
:as_mom
select kaden_t.eq('ママは、パパが起こしたできごとを決められる', kaden_t.count($$update kaden_incidents set pick = 3 returning 1$$), 1::bigint);
select kaden_t.raises('選択肢は0〜3', $$update kaden_incidents set pick = 4$$, 'pick_check');
select kaden_t.raises('できごとの種類は直せない(列の権限)', $$update kaden_incidents set tpl = 'egg'$$, 'permission denied');
select kaden_t.eq('ママは、旅行を登録できる', kaden_t.count(format($$insert into kaden_holidays (home_id, from_date, to_date) values (%L, '2026-12-28', '2026-12-30') returning 1$$, :H1)), 1::bigint);
select kaden_t.raises('帰る日は出発の日より前にできない', format($$insert into kaden_holidays (home_id, from_date, to_date) values (%L, '2026-12-30', '2026-12-28')$$, :H1), 'kaden_holidays_range');
select kaden_t.eq('ママは、ありがとうを伝えられる', kaden_t.count(format($$insert into kaden_thanks (home_id, month) values (%L, '2026-12') returning 1$$, :H1)), 1::bigint);
select kaden_t.raises('同じ月は二重にできない', format($$insert into kaden_thanks (home_id, month) values (%L, '2026-12')$$, :H1), 'duplicate key');
select kaden_t.eq('ママは、お手入れを記録できる', kaden_t.count(format($$insert into kaden_care (appliance_id, care_key, home_id, last_done) values (%L, 'tub', %L, '2026-12-01') returning 1$$, :A2, :H1)), 1::bigint);
:as_dad
select kaden_t.eq('パパは、お手入れの日を直せる', kaden_t.count($$update kaden_care set last_done = '2026-12-04' returning 1$$), 1::bigint);
select kaden_t.raises('お手入れの家電は付け替えられない(列の権限)', format($$update kaden_care set appliance_id = %L$$, :A1), 'permission denied');
:as_outsider
select kaden_t.eq('別の家族の人から、家の下の記録は見えない',
  kaden_t.count('select * from kaden_reports') + kaden_t.count('select * from kaden_incidents') + kaden_t.count('select * from kaden_holidays')
  + kaden_t.count('select * from kaden_thanks') + kaden_t.count('select * from kaden_care'), 0::bigint);
select kaden_t.denied('別の家族の人は、きろくを消せない', $$delete from kaden_reports returning 1$$);
select kaden_t.denied('別の家族の人は、できごとを決められない', $$update kaden_incidents set pick = 0 returning 1$$);
select kaden_t.raises('別の家族の家には、きろくを足せない', format($$insert into kaden_reports (home_id, appliance_id, date, kind) values (%L, %L, '2026-12-04', 'off')$$, :H1, :A1), 'row-level security');
:as_anon
select kaden_t.eq('未ログインから、きろくは見えない', kaden_t.count('select * from kaden_reports'), 0::bigint);

-- =====================================================================
-- 4. 退会・家族を抜ける
-- =====================================================================
:as_postgres
insert into kaden_homes (id, created_by, name, president) values (:H3, :solo, '鈴木家', '鈴木');
delete from auth.users where id = :solo;
select kaden_t.eq('ひとりで使っていた人が退会すると、家も消える', (select count(*) from kaden_homes where id = :H3), 0::bigint);
delete from group_members where user_id = :mom;
select kaden_t.eq('ママが家族を抜けると、家は残るおばあちゃんへ移る', (select created_by::text from kaden_homes where id = :H1), '55555555-5555-5555-5555-555555555555');
select kaden_t.eq('家の家電・きろくは残る', (select count(*) from kaden_appliances where home_id = :H1) + (select count(*) from kaden_reports where home_id = :H1), 4::bigint);
:as_mom
select kaden_t.eq('抜けたママからは、家は見えなくなる', kaden_t.count('select * from kaden_homes'), 0::bigint);
:as_dad
select kaden_t.eq('残ったパパからは、家が見え続ける', kaden_t.count('select * from kaden_homes'), 1::bigint);
:as_postgres
delete from kaden_homes where id = :H1;
select kaden_t.eq('家を消すと、家の下の行もすべて消える',
  (select count(*) from kaden_appliances where home_id = :H1) + (select count(*) from kaden_reports where home_id = :H1)
  + (select count(*) from kaden_incidents where home_id = :H1) + (select count(*) from kaden_care where home_id = :H1), 0::bigint);

\o
\echo 'kaden RLS tests: all passed'
rollback;
