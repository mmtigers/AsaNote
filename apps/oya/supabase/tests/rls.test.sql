-- おやノートの権限(RLS・RPC)のテスト。素の Postgres で実行する(scripts/test-db.sh、CI の ci-oya.yml)。
--
-- 前提: ルートの supabase/ci/supabase-stub.sql と supabase/schema.sql を適用済みの DB。
-- 全体を1つのトランザクションで実行し、最後に rollback する(DB に何も残さない)。
-- 利用者の切り替えは、PostgREST と同じく「JWT の sub を設定して authenticated ロールになる」ことで再現する
-- (下の :as_xxx)。失敗すると FAIL: ... の例外で止まる(psql -v ON_ERROR_STOP=1 で実行すること)。
--
-- 登場人物
--   家族1: 管理者(admin) / 父・母(parent) / 長男(viewer)
--   家族2: 管理者2(admin) / 祖父(parent)   … 写真が無い家族。家族1とのデータ分離の確認にも使う
--   部外者(outsider): どの家族にも属さないログイン済みアカウント
--   未ログイン(anon)

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- テスト用の補助(トランザクションごと消える)
-- ---------------------------------------------------------------------
create schema oya_test;
grant usage on schema oya_test to anon, authenticated;

create function oya_test.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function oya_test.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

create function oya_test.raises(label text, sql text, pattern text) returns void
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

-- 書き込みが拒否されること(RLS で0件になる、またはエラーになる)。実際の Supabase は storage.objects の直接の
-- delete をトリガーで拒否し(Storage API を使う決まり)、RLS より先にエラーになるため、どちらでも拒否として扱う。
create function oya_test.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := oya_test.count(sql);
  exception when others then
    raise notice 'ok: % (%)', label, sqlerrm;
    return;
  end;
  if n <> 0 then
    raise exception 'FAIL: % (expected denied, but % rows affected)', label, n;
  end if;
  raise notice 'ok: % (0 rows)', label;
end $$;

-- 結果を受け渡すための一時表(テストの補助なので RLS の対象外)。
create table oya_test.vars (key text primary key, value text);
grant all on oya_test.vars to anon, authenticated;

create function oya_test.set_var(k text, v text) returns void
language sql as $$ insert into oya_test.vars values (k, v) on conflict (key) do update set value = excluded.value $$;
create function oya_test.var(k text) returns text
language sql as $$ select value from oya_test.vars where key = k $$;

\set father   '''11111111-1111-1111-1111-111111111111'''
\set mother   '''22222222-2222-2222-2222-222222222222'''
\set admin    '''33333333-3333-3333-3333-333333333333'''
\set viewer   '''44444444-4444-4444-4444-444444444444'''
\set outsider '''55555555-5555-5555-5555-555555555555'''
\set admin2   '''66666666-6666-6666-6666-666666666666'''
\set grandpa  '''77777777-7777-7777-7777-777777777777'''
\set guest    '''88888888-8888-8888-8888-888888888888'''

insert into auth.users (id, email) values
  (:father, 'father@example.com'), (:mother, 'mother@example.com'), (:admin, 'admin@example.com'),
  (:viewer, 'viewer@example.com'), (:outsider, 'outsider@example.com'), (:admin2, 'admin2@example.com'),
  (:grandpa, 'grandpa@example.com'), (:guest, 'guest@example.com');

\set as_anon     'reset role; select set_config(''request.jwt.claim.sub'', '''', true); set local role anon;'
\set as_father   'reset role; select set_config(''request.jwt.claim.sub'', ' :father ', true); set local role authenticated;'
\set as_mother   'reset role; select set_config(''request.jwt.claim.sub'', ' :mother ', true); set local role authenticated;'
\set as_admin    'reset role; select set_config(''request.jwt.claim.sub'', ' :admin ', true); set local role authenticated;'
\set as_viewer   'reset role; select set_config(''request.jwt.claim.sub'', ' :viewer ', true); set local role authenticated;'
\set as_outsider 'reset role; select set_config(''request.jwt.claim.sub'', ' :outsider ', true); set local role authenticated;'
\set as_admin2   'reset role; select set_config(''request.jwt.claim.sub'', ' :admin2 ', true); set local role authenticated;'
\set as_grandpa  'reset role; select set_config(''request.jwt.claim.sub'', ' :grandpa ', true); set local role authenticated;'
\set as_guest   'reset role; select set_config(''request.jwt.claim.sub'', ' :guest ', true); set local role authenticated;'
\set as_postgres 'reset role; select set_config(''request.jwt.claim.sub'', '''', true);'

\set QUIET 0
\pset tuples_only on
\pset format unaligned
\o /dev/null

-- =====================================================================
-- 0. 関数の実行権限・search_path(ほかのアプリの rls.test.sql と同じ検査。#496)
-- =====================================================================
:as_postgres
select oya_test.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select oya_test.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');
-- 判定用の関数は RLS のポリシー(to authenticated)とトリガーの中で使うので、ログインした利用者は実行できる。
select oya_test.eq('ログインした利用者は oya_my_family() を実行できる', has_function_privilege('authenticated', 'oya_my_family()', 'execute'), true);
select oya_test.eq('ログインした利用者は oya_my_role() を実行できる', has_function_privilege('authenticated', 'oya_my_role()', 'execute'), true);
select oya_test.eq('未ログインは oya_my_family() を実行できない', has_function_privilege('anon', 'oya_my_family()', 'execute'), false);
select oya_test.eq('未ログインは oya_my_role() を実行できない', has_function_privilege('anon', 'oya_my_role()', 'execute'), false);

:as_anon
select oya_test.raises('未ログインは oya_my_family() を呼べない', $$select oya_my_family()$$, 'permission denied');
select oya_test.raises('未ログインは oya_my_role() を呼べない', $$select oya_my_role()$$, 'permission denied');

-- =====================================================================
-- 1. 家族の作成と招待
-- =====================================================================
:as_anon
select oya_test.raises('未ログインは家族を作れない', $$select create_oya_family('管理者')$$, 'permission denied|not_authenticated');

:as_admin
select oya_test.set_var('family1', create_oya_family('管理者', '実家')::text);
select oya_test.raises('家族に属している人は、もう1つ家族を作れない', $$select create_oya_family('管理者')$$, 'already_in_family');
select oya_test.eq('管理者の役割は admin', oya_my_role(), 'admin');
select oya_test.set_var('code_father', create_oya_invite('parent', '父'));
select oya_test.set_var('code_mother', create_oya_invite('parent', '母'));
select oya_test.set_var('code_viewer', create_oya_invite('viewer', '長男'));
select oya_test.set_var('code_expired', create_oya_invite('parent', '期限切れ'));
select oya_test.eq('招待コードは紛らわしい文字(0/O/1/I)を含まない8桁', oya_test.var('code_father') ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$', true);
select oya_test.raises('招待の役割は parent / admin / viewer だけ', $$select create_oya_invite('owner', '誰か')$$, 'oya_invites_role_check');
select oya_test.eq('管理者は自分の家族の招待コードを読める', oya_test.count('select * from oya_invites'), 4::bigint);

:as_postgres
update oya_invites set expires_at = now() - interval '1 minute' where code = oya_test.var('code_expired');

:as_father
select oya_test.eq('父は招待コードで参加する', redeem_oya_invite(lower(oya_test.var('code_father'))), oya_test.var('family1')::uuid);
select oya_test.eq('父の役割は parent(発行時に決めた役割)', oya_my_role(), 'parent');
select oya_test.raises('親は招待コードを発行できない', $$select create_oya_invite('viewer', '誰か')$$, 'not_admin');
select oya_test.eq('親は招待コードを読めない', oya_test.count('select * from oya_invites'), 0::bigint);

:as_mother
select oya_test.eq('使用済みの招待コードは使えない(null が返る)', redeem_oya_invite(oya_test.var('code_father')), null::uuid);
select oya_test.eq('期限切れの招待コードは使えない(null が返る)', redeem_oya_invite(oya_test.var('code_expired')), null::uuid);
select redeem_oya_invite(oya_test.var('code_mother'));

:as_viewer
select redeem_oya_invite(oya_test.var('code_viewer'));
select oya_test.raises('閲覧者は招待コードを発行できない', $$select create_oya_invite('viewer', '誰か')$$, 'not_admin');

:as_admin2
select oya_test.set_var('family2', create_oya_family('管理者2')::text);
select oya_test.set_var('code_grandpa', create_oya_invite('parent', '祖父'));

:as_grandpa
select redeem_oya_invite(oya_test.var('code_grandpa'));

:as_father
select oya_test.eq('存在しないコードは使えない(null が返る)', redeem_oya_invite('XXXXXXXX'), null::uuid);

-- 招待コードの総当たり対策(#291): 15分のうちに5回失敗すると、そこから15分は invite_locked。成功すると数え直す。
-- (テストは1つのトランザクションなので now() が進まない。時間の経過は、postgres で試行の表の時刻をずらして再現する)
:as_admin
select oya_test.set_var('code_guest', create_oya_invite('viewer', '来客'));
:as_guest
select oya_test.eq('間違ったコードは null(1回目)', redeem_oya_invite('WRONG001'), null::uuid);
select oya_test.eq('間違ったコードは null(2回目)', redeem_oya_invite('WRONG002'), null::uuid);
select oya_test.eq('間違ったコードは null(3回目)', redeem_oya_invite('WRONG003'), null::uuid);
select oya_test.eq('間違ったコードは null(4回目)', redeem_oya_invite('WRONG004'), null::uuid);
select oya_test.eq('間違ったコードは null(5回目)', redeem_oya_invite('WRONG005'), null::uuid);
select oya_test.raises('5回失敗すると、正しいコードでも invite_locked', $$select redeem_oya_invite(oya_test.var('code_guest'))$$, 'invite_locked');
select oya_test.eq('試行の表は、利用者からは直接読めない', oya_test.count('select * from oya_invite_redeem_attempts'), 0::bigint);
:as_postgres
update oya_invite_redeem_attempts set locked_until = now() - interval '1 second', window_started_at = now() - interval '20 minutes';
:as_guest
select oya_test.eq('ロックが明ければ、正しいコードで参加できる', redeem_oya_invite(oya_test.var('code_guest')), oya_test.var('family1')::uuid);
:as_postgres
select oya_test.eq('参加できたら、失敗の回数は 0 に戻る', (select failed_count from oya_invite_redeem_attempts where user_id = :guest), 0);
-- 後の確認(メンバー数・招待コード数)に影響しないよう、来客の参加と招待コードを片づける。
delete from oya_members where user_id = :guest;
delete from oya_invites where code = oya_test.var('code_guest');
:as_father

-- =====================================================================
-- 2. メンバー・家族の見え方
-- =====================================================================
:as_father
select oya_test.eq('親は同じ家族のメンバー(表示名)を読める', oya_test.count('select * from oya_members'), 4::bigint);
select oya_test.eq('親から見える家族は自分の家族だけ', oya_test.count('select * from oya_families'), 1::bigint);

:as_admin2
select oya_test.eq('別の家族の管理者からは、家族1のメンバーが見えない', oya_test.count('select * from oya_members where family_id = ' || quote_literal(oya_test.var('family1'))), 0::bigint);

:as_outsider
select oya_test.eq('部外者からはメンバーが見えない', oya_test.count('select * from oya_members'), 0::bigint);
select oya_test.eq('部外者からは家族が見えない', oya_test.count('select * from oya_families'), 0::bigint);
select oya_test.eq('部外者からは招待コードが見えない', oya_test.count('select * from oya_invites'), 0::bigint);

:as_anon
select oya_test.eq('未ログインからはメンバーが見えない', oya_test.count('select * from oya_members'), 0::bigint);

:as_admin
select oya_test.raises('メンバーを直接追加できない(RPC だけ)', format($$insert into oya_members (family_id, user_id, role, display_name) values (%L, %L, 'admin', '乗っ取り')$$, oya_test.var('family1'), :outsider), 'row-level security');

:as_father
select oya_test.eq('親は自分の役割を直接書き換えられない(0件)', oya_test.count($$update oya_members set role = 'admin' where user_id = auth.uid() returning 1$$), 0::bigint);

-- =====================================================================
-- 3. 記録の作成・重複・日付・保護される列
-- =====================================================================
:as_father
select oya_test.eq('父は今日の記録を作れる(family_id はサーバーが入れる)',
  oya_test.count($$insert into oya_records (record_date, breakfast, medication, went_out, memo) values (oya_today_jst(), 'ate', 'taken', false, '父のメモ') returning 1$$), 1::bigint);
select oya_test.eq('family_id は父の家族', (select family_id::text from oya_records where user_id = auth.uid()), oya_test.var('family1'));
select oya_test.eq('未入力の項目は null のまま(「しなかった」と区別)', (select lunch is null and shopping is null and went_out = false from oya_records where user_id = auth.uid()), true);
select oya_test.raises('同じ日付の記録は重複して作れない', $$insert into oya_records (record_date) values (oya_today_jst())$$, 'oya_records_user_id_record_date_key');
select oya_test.eq('upsert(on conflict)で同じ日付の記録を更新できる',
  oya_test.count($$insert into oya_records (record_date, lunch) values (oya_today_jst(), 'little') on conflict (user_id, record_date) do update set lunch = excluded.lunch returning 1$$), 1::bigint);
select oya_test.eq('upsert の後も1件', oya_test.count('select * from oya_records where user_id = auth.uid()'), 1::bigint);
select oya_test.raises('未来の日付(日本時間の明日)は記録できない', $$insert into oya_records (record_date) values (oya_today_jst() + 1)$$, 'future_date');
select oya_test.eq('過去の日付は制限なく記録できる', oya_test.count($$insert into oya_records (record_date) values (oya_today_jst() - 400) returning 1$$), 1::bigint);
insert into oya_records (record_date, completed_at) values (oya_today_jst() - 3, now());
select oya_test.eq('クライアントは completed_at を入れられない(insert)', (select completed_at is null from oya_records where record_date = oya_today_jst() - 3), true);
select oya_test.raises('食事は決まった値だけ', $$insert into oya_records (record_date, dinner) values (oya_today_jst() - 5, 'lots')$$, 'oya_records_dinner_check');
select oya_test.raises('メモは2000文字まで', $$insert into oya_records (record_date, memo) values (oya_today_jst() - 6, repeat('あ', 2001))$$, 'oya_records_memo_check');
update oya_records set record_date = oya_today_jst() - 10, user_id = :mother where record_date = oya_today_jst();
select oya_test.eq('日付と持ち主は更新で変えられない', oya_test.count('select * from oya_records where user_id = auth.uid() and record_date = oya_today_jst()'), 1::bigint);
select oya_test.eq('親は自分の記録を削除できない(記録は削除しない)', oya_test.count('delete from oya_records returning 1'), 0::bigint);

:as_mother
select oya_test.eq('母は自分の今日の記録を作れる', oya_test.count($$insert into oya_records (record_date, breakfast, memo) values (oya_today_jst(), 'none', '母のメモ') returning 1$$), 1::bigint);
select oya_test.raises('母は父の名前で記録を作れない', format($$insert into oya_records (user_id, record_date) values (%L, oya_today_jst() - 1)$$, :father), 'row-level security');

-- =====================================================================
-- 4. 父母の分離と、家族の閲覧
-- =====================================================================
:as_mother
select oya_test.eq('母からは父の記録が見えない', oya_test.count(format('select * from oya_records where user_id = %L', :father)), 0::bigint);
select oya_test.eq('母から見える記録は自分の分だけ', oya_test.count('select * from oya_records'), 1::bigint);
select oya_test.eq('母は父の記録を更新できない(0件)', oya_test.count(format($$update oya_records set memo = '書き換え' where user_id = %L returning 1$$, :father)), 0::bigint);

:as_father
select oya_test.eq('父からは母の記録が見えない', oya_test.count(format('select * from oya_records where user_id = %L', :mother)), 0::bigint);
select oya_test.eq('父のメモは書き換えられていない', (select memo from oya_records where record_date = oya_today_jst()), '父のメモ');

:as_admin
select oya_test.eq('管理者は父母の記録を両方読める', oya_test.count('select distinct user_id from oya_records'), 2::bigint);
select oya_test.raises('管理者は記録を作れない(代理入力しない)', $$insert into oya_records (record_date) values (oya_today_jst())$$, 'not_a_parent');
select oya_test.eq('管理者は親の記録を更新できない(0件)', oya_test.count($$update oya_records set memo = '代理' returning 1$$), 0::bigint);

:as_viewer
select oya_test.eq('閲覧者は父母の記録を両方読める', oya_test.count('select distinct user_id from oya_records'), 2::bigint);
select oya_test.raises('閲覧者は記録を作れない', $$insert into oya_records (record_date) values (oya_today_jst())$$, 'not_a_parent');
select oya_test.eq('閲覧者は親の記録を更新できない(0件)', oya_test.count($$update oya_records set memo = '閲覧者' returning 1$$), 0::bigint);

:as_admin2
select oya_test.eq('別の家族の管理者からは、家族1の記録が見えない', oya_test.count(format('select * from oya_records where family_id = %L', oya_test.var('family1'))), 0::bigint);

:as_grandpa
select oya_test.eq('別の家族の親からは、家族1の記録が見えない', oya_test.count('select * from oya_records'), 0::bigint);

:as_outsider
select oya_test.eq('部外者からは記録が見えない', oya_test.count('select * from oya_records'), 0::bigint);
select oya_test.raises('部外者は記録を作れない', $$insert into oya_records (record_date) values (oya_today_jst())$$, 'not_a_parent');

:as_anon
select oya_test.eq('未ログインからは記録が見えない', oya_test.count('select * from oya_records'), 0::bigint);

-- =====================================================================
-- 5. 写真の管理(家族管理者だけ)と Storage
-- =====================================================================
:as_postgres
select oya_test.set_var('photo_a', 'aaaaaaaa-0000-0000-0000-000000000001');
select oya_test.set_var('photo_b', 'aaaaaaaa-0000-0000-0000-000000000002');
select oya_test.set_var('photo_c', 'aaaaaaaa-0000-0000-0000-000000000003');

:as_admin
select oya_test.eq('管理者は自分の家族のフォルダへ写真をアップロードできる',
  oya_test.count(format($$insert into storage.objects (bucket_id, name) values
    ('grandchild-photos', %1$L || '/' || %2$L || '.jpg'), ('grandchild-photos', %1$L || '/' || %3$L || '.jpg'), ('grandchild-photos', %1$L || '/' || %4$L || '.jpg') returning 1$$,
    oya_test.var('family1'), oya_test.var('photo_a'), oya_test.var('photo_b'), oya_test.var('photo_c'))), 3::bigint);
select oya_test.eq('管理者は写真を登録できる',
  oya_test.count(format($$insert into oya_photos (id, family_id, storage_path) values
    (%2$L, %1$L, %1$L || '/' || %2$L || '.jpg'), (%3$L, %1$L, %1$L || '/' || %3$L || '.jpg'), (%4$L, %1$L, %1$L || '/' || %4$L || '.jpg') returning 1$$,
    oya_test.var('family1'), oya_test.var('photo_a'), oya_test.var('photo_b'), oya_test.var('photo_c'))), 3::bigint);
select oya_test.eq('created_by は登録した管理者', (select count(*) from oya_photos where created_by = auth.uid()), 3::bigint);
select oya_test.raises('写真のパスは {family_id}/{id}.jpg の形だけ',
  format($$insert into oya_photos (family_id, storage_path) values (%L, 'other/path.jpg')$$, oya_test.var('family1')), 'oya_photos_check');
select oya_test.raises('別の家族のフォルダへはアップロードできない',
  format($$insert into storage.objects (bucket_id, name) values ('grandchild-photos', %L || '/x.jpg')$$, oya_test.var('family2')), 'row-level security');
select oya_test.raises('別の家族の写真は登録できない',
  format($$insert into oya_photos (id, family_id, storage_path) values ('bbbbbbbb-0000-0000-0000-000000000001', %1$L, %1$L || '/bbbbbbbb-0000-0000-0000-000000000001.jpg')$$, oya_test.var('family2')), 'row-level security');
update oya_photos set storage_path = 'x/y.jpg', family_id = oya_test.var('family2')::uuid where id = oya_test.var('photo_a')::uuid;
select oya_test.eq('写真の家族とパスは更新で変えられない', (select storage_path from oya_photos where id = oya_test.var('photo_a')::uuid), oya_test.var('family1') || '/' || oya_test.var('photo_a') || '.jpg');

:as_viewer
select oya_test.eq('閲覧者は家族の写真を読める', oya_test.count('select * from oya_photos'), 3::bigint);
select oya_test.eq('閲覧者は家族の写真のファイルを読める', oya_test.count($$select * from storage.objects where bucket_id = 'grandchild-photos'$$), 3::bigint);
select oya_test.raises('閲覧者は写真をアップロードできない',
  format($$insert into storage.objects (bucket_id, name) values ('grandchild-photos', %L || '/v.jpg')$$, oya_test.var('family1')), 'row-level security');
select oya_test.raises('閲覧者は写真を登録できない',
  format($$insert into oya_photos (id, family_id, storage_path) values ('cccccccc-0000-0000-0000-000000000001', %1$L, %1$L || '/cccccccc-0000-0000-0000-000000000001.jpg')$$, oya_test.var('family1')), 'row-level security');
select oya_test.eq('閲覧者は写真を無効化できない(0件)', oya_test.count('update oya_photos set active = false returning 1'), 0::bigint);
select oya_test.eq('閲覧者は写真を削除できない(0件)', oya_test.count('delete from oya_photos returning 1'), 0::bigint);
select oya_test.denied('閲覧者は写真のファイルを削除できない', 'delete from storage.objects returning 1');

:as_father
select oya_test.eq('親は、表示される前の写真を読めない', oya_test.count('select * from oya_photos'), 0::bigint);
select oya_test.eq('親は、表示される前の写真のファイルを読めない', oya_test.count('select * from storage.objects'), 0::bigint);
select oya_test.denied('親は写真のファイルを削除できない', 'delete from storage.objects returning 1');
select oya_test.raises('親は写真をアップロードできない',
  format($$insert into storage.objects (bucket_id, name) values ('grandchild-photos', %L || '/p.jpg')$$, oya_test.var('family1')), 'row-level security');
select oya_test.raises('親は写真を登録できない',
  format($$insert into oya_photos (id, family_id, storage_path) values ('dddddddd-0000-0000-0000-000000000001', %1$L, %1$L || '/dddddddd-0000-0000-0000-000000000001.jpg')$$, oya_test.var('family1')), 'row-level security');
select oya_test.eq('親は写真を無効化できない(0件)', oya_test.count('update oya_photos set active = false returning 1'), 0::bigint);
select oya_test.eq('親は写真を削除できない(0件)', oya_test.count('delete from oya_photos returning 1'), 0::bigint);
select oya_test.raises('親は表示の履歴を直接作れない',
  format($$insert into oya_photo_reveals (user_id, record_date, photo_id) values (auth.uid(), oya_today_jst() - 20, %L)$$, oya_test.var('photo_a')), 'row-level security');

:as_admin2
select oya_test.eq('別の家族の管理者からは、家族1の写真が見えない', oya_test.count('select * from oya_photos'), 0::bigint);
select oya_test.eq('別の家族の管理者からは、家族1の写真のファイルが見えない', oya_test.count('select * from storage.objects'), 0::bigint);
select oya_test.eq('別の家族の管理者は、家族1の写真を無効化できない(0件)', oya_test.count('update oya_photos set active = false returning 1'), 0::bigint);
select oya_test.eq('別の家族の管理者は、家族1の写真を削除できない(0件)', oya_test.count('delete from oya_photos returning 1'), 0::bigint);
select oya_test.denied('別の家族の管理者は、家族1の写真のファイルを削除できない',
  format($$delete from storage.objects where name like %L returning 1$$, oya_test.var('family1') || '/%'));

:as_outsider
select oya_test.eq('部外者からは写真が見えない', oya_test.count('select * from oya_photos'), 0::bigint);
select oya_test.eq('部外者からは写真のファイルが見えない', oya_test.count('select * from storage.objects'), 0::bigint);

:as_anon
select oya_test.eq('未ログインからは写真のファイルが見えない', oya_test.count('select * from storage.objects'), 0::bigint);

-- =====================================================================
-- 6. 完了と写真の表示
-- =====================================================================
:as_father
select oya_test.raises('記録が無い日は完了できない', $$select * from complete_oya_record(oya_today_jst() - 30)$$, 'record_not_found');
select oya_test.set_var('father_today_photo', (select photo_id::text from complete_oya_record(oya_today_jst())));
select oya_test.eq('完了すると、家族の写真が1枚選ばれる', oya_test.var('father_today_photo') in (oya_test.var('photo_a'), oya_test.var('photo_b'), oya_test.var('photo_c')), true);
select oya_test.eq('完了の時刻が入る', (select completed_at is not null from oya_records where record_date = oya_today_jst()), true);
select oya_test.eq('もう一度呼んでも同じ写真(再抽選しない)', (select photo_id::text from complete_oya_record(oya_today_jst())), oya_test.var('father_today_photo'));
select oya_test.eq('表示の履歴は1日1件', oya_test.count('select * from oya_photo_reveals'), 1::bigint);
select oya_test.eq('親は、表示された写真だけを読める', oya_test.count('select * from oya_photos'), 1::bigint);
select oya_test.eq('親は、表示された写真のファイルだけを読める', oya_test.count('select * from storage.objects'), 1::bigint);
select oya_test.set_var('father_completed_at', (select completed_at::text from oya_records where record_date = oya_today_jst()));
update oya_records set memo = '完了後に修正', completed_at = null where record_date = oya_today_jst();
select oya_test.eq('完了後に修正しても、完了状態は維持される', (select completed_at::text from oya_records where record_date = oya_today_jst()), oya_test.var('father_completed_at'));
select oya_test.eq('修正しても写真は増えない', (select photo_id::text from complete_oya_record(oya_today_jst())), oya_test.var('father_today_photo'));
select oya_test.eq('修正の後も表示の履歴は1件', oya_test.count('select * from oya_photo_reveals'), 1::bigint);

-- 直前と同じ写真が続かない(有効な写真が3枚あるので、毎回直前の1枚は候補から外れる)。
insert into oya_records (record_date) values (oya_today_jst() - 1), (oya_today_jst() - 2);
select oya_test.set_var('father_d2_photo', (select photo_id::text from complete_oya_record(oya_today_jst() - 2)));
select oya_test.set_var('father_d1_photo', (select photo_id::text from complete_oya_record(oya_today_jst() - 1)));
select oya_test.eq('直前と同じ写真は続かない(1)', oya_test.var('father_d1_photo') <> oya_test.var('father_d2_photo'), true);

:as_mother
select oya_test.eq('母からは父に表示された写真が見えない', oya_test.count('select * from oya_photos'), 0::bigint);
select oya_test.eq('母からは父に表示された写真のファイルが見えない', oya_test.count('select * from storage.objects'), 0::bigint);
select oya_test.eq('母からは父の表示の履歴が見えない', oya_test.count('select * from oya_photo_reveals'), 0::bigint);
select oya_test.eq('母の完了と写真は、父とは別に決まる', (select photo_id is not null from complete_oya_record(oya_today_jst())), true);
select oya_test.eq('母の表示の履歴は母の分だけ', oya_test.count('select * from oya_photo_reveals'), 1::bigint);

:as_admin
select oya_test.raises('管理者は記録を完了できない', $$select * from complete_oya_record(oya_today_jst())$$, 'not_a_parent');
select oya_test.eq('管理者からは親の表示の履歴が見えない', oya_test.count('select * from oya_photo_reveals'), 0::bigint);
-- 無効化した写真は、これからの抽選に使わない。有効な写真が1枚だけなら、直前と同じでもそれを使う。
update oya_photos set active = false where id <> oya_test.var('father_d1_photo')::uuid;

:as_father
insert into oya_records (record_date) values (oya_today_jst() - 3) on conflict (user_id, record_date) do nothing;
select oya_test.eq('有効な写真が1枚だけなら、直前と同じでもそれを使う', (select photo_id::text from complete_oya_record(oya_today_jst() - 3)), oya_test.var('father_d1_photo'));
select oya_test.eq('無効化された写真でも、表示済みなら親は見返せる', oya_test.count(format('select * from oya_photos where id = %L', oya_test.var('father_d2_photo'))), 1::bigint);

:as_admin
select oya_test.eq('管理者は家族の写真を無効化できる', oya_test.count('update oya_photos set active = false returning 1'), 3::bigint);

:as_father
insert into oya_records (record_date) values (oya_today_jst() - 4);
select oya_test.eq('有効な写真が無いときも完了できる(写真は返さない)', (select photo_id is null and completed_at is not null from complete_oya_record(oya_today_jst() - 4)), true);
select oya_test.eq('写真が無いときは、表示の履歴を作らない', oya_test.count('select * from oya_photo_reveals where record_date = oya_today_jst() - 4'), 0::bigint);

:as_admin
select oya_test.eq('管理者は無効化した写真を有効に戻せる',
  oya_test.count(format('update oya_photos set active = true where id = %L returning 1', oya_test.var('photo_c'))), 1::bigint);

:as_father
select oya_test.eq('写真が追加された後にもう一度呼ぶと、その日の写真が選ばれる', (select photo_id::text from complete_oya_record(oya_today_jst() - 4)), oya_test.var('photo_c'));

:as_admin
select oya_test.eq('管理者は家族の写真を削除できる',
  oya_test.count(format('delete from oya_photos where id = %L returning 1', oya_test.var('photo_c'))), 1::bigint);

:as_father
select oya_test.eq('写真が削除されると、その日の写真は返らない(再抽選しない)', (select photo_id is null from complete_oya_record(oya_today_jst() - 4)), true);

:as_grandpa
insert into oya_records (record_date, condition) values (oya_today_jst(), 'good');
select oya_test.eq('写真が1枚も無い家族でも完了できる', (select photo_id is null and completed_at is not null from complete_oya_record(oya_today_jst())), true);

:as_anon
select oya_test.raises('未ログインは完了できない', $$select * from complete_oya_record(oya_today_jst())$$, 'permission denied|not_authenticated');

-- =====================================================================
-- 7. メンバーの管理
-- =====================================================================
:as_viewer
select oya_test.raises('閲覧者は他のメンバーを外せない', format('select remove_oya_member(%L)', :father), 'not_admin');
select oya_test.raises('閲覧者は役割を変えられない', format($$select set_oya_member_role(%L, 'admin')$$, :viewer), 'not_admin');

:as_admin2
select oya_test.raises('別の家族の管理者は、家族1のメンバーを外せない', format('select remove_oya_member(%L)', :father), 'member_not_found');

:as_admin
select oya_test.raises('他のメンバーが残るのに、最後の管理者は抜けられない', format('select remove_oya_member(%L)', :admin), 'last_admin');
select oya_test.raises('最後の管理者は、自分を管理者以外にできない', format($$select set_oya_member_role(%L, 'viewer')$$, :admin), 'last_admin');
select set_oya_member_role(:viewer, 'admin');
select oya_test.eq('管理者は役割を変えられる', (select role from oya_members where user_id = :viewer), 'admin');
select set_oya_member_role(:viewer, 'viewer');
select remove_oya_member(:mother);
select oya_test.eq('管理者はメンバーを外せる', oya_test.count(format('select * from oya_members where user_id = %L', :mother)), 0::bigint);
select oya_test.eq('外れた親の記録は家族に残る(管理者は読める)', oya_test.count(format('select * from oya_records where user_id = %L', :mother)), 1::bigint);

:as_mother
select oya_test.eq('外れた親は自分の記録を読める', oya_test.count('select * from oya_records'), 1::bigint);
select oya_test.raises('外れた親は記録を作れない', $$insert into oya_records (record_date) values (oya_today_jst() - 1)$$, 'not_a_parent');
select oya_test.eq('外れた親は記録を更新できない(0件)', oya_test.count($$update oya_records set memo = 'x' returning 1$$), 0::bigint);
select oya_test.eq('外れた親からは家族のメンバーが見えない', oya_test.count('select * from oya_members'), 0::bigint);

:as_father
select remove_oya_member(:father);
select oya_test.eq('親は自分で家族から抜けられる', oya_my_family() is null, true);

-- =====================================================================
-- 8. アカウントの削除
-- =====================================================================
:as_postgres
delete from auth.users where id = :father;
select oya_test.eq('アカウントを削除すると、その人の記録が消える', (select count(*) from oya_records where user_id = :father), 0::bigint);
select oya_test.eq('アカウントを削除すると、その人の表示の履歴が消える', (select count(*) from oya_photo_reveals where user_id = :father), 0::bigint);

\o
\echo 'oya RLS tests: all passed'
rollback;
