-- 共通表(ルートの supabase/schema.sql。全アプリが使う「正」)の権限(RLS・列の権限・Storage・RPC・トリガー)のテスト。
-- 素の Postgres で実行する(apps/asa/scripts/test-db.sh → scripts/db/test-db.sh --root、CI の ci.yml。#491)。
-- 書き方は、ほかのアプリ(apps/osake/supabase/tests/rls.test.sql など)と同じ。
--
-- 前提: ルートの supabase/ci/supabase-stub.sql → ルートの supabase/schema.sql(2回)を適用済みの DB。
-- 全体を1つのトランザクションで実行し、最後に rollback する(DB に何も残さない)。
-- 利用者の切り替えは、PostgREST と同じく「JWT の sub を設定して authenticated ロールになる」ことで再現する
-- (下の :as_xxx)。失敗すると FAIL: ... の例外で止まる(psql -v ON_ERROR_STOP=1 で実行すること)。
--
-- 登場人物
--   家族A: ママ(mom)が作り、パパ(dad)が招待コードで入る
--   家族B: 別の家族の人(outsider)。ひとりだけの家族
--   ひとり(solo): グループに属さない
--   未ログイン(anon)

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- テスト用の補助(トランザクションごと消える)
-- ---------------------------------------------------------------------
create schema common_t;
grant usage on schema common_t to anon, authenticated;

create function common_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function common_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function common_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function common_t.raises(label text, sql text, pattern text) returns void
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

-- 書き込み・読み取りが拒否されること(RLS で0件になる、またはエラーになる)。
create function common_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := common_t.count(sql);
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

insert into auth.users (id, email) values
  (:mom, 'mom@example.com'), (:dad, 'dad@example.com'), (:solo, 'solo@example.com'), (:outsider, 'outsider@example.com');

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
-- 1. 関数の実行権限(ログイン前に使わない関数は、未ログインから呼べない)
-- =====================================================================
:as_postgres
select common_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select common_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');
-- 画面の rpc と、group_members のポリシーの中で使う関数は、ログインした利用者が実行できる(外しすぎていない)。
select common_t.eq('ログインした利用者は、グループの関数を実行できる',
  (select bool_and(has_function_privilege('authenticated', f, 'execute'))
   from unnest(array['create_group()', 'redeem_group_invite(text)', 'get_group_members()', 'is_fellow_group_member(uuid)']) f), true);
select common_t.eq('トリガー・定期実行の関数は、ログインした利用者も直接は実行できない',
  (select bool_or(has_function_privilege('authenticated', f, 'execute'))
   from unnest(array['client_errors_enforce_cap()', 'transfer_children_on_group_leave()', 'cleanup_empty_groups_and_invites()', 'cleanup_old_logs()', 'storage_cleanup_enqueue()']) f), false);

:as_anon
select common_t.raises('未ログインは、グループを作れない', 'select create_group()', 'permission denied');
select common_t.raises('未ログインは、招待コードを使えない', $$select redeem_group_invite('AAAAAAAA')$$, 'permission denied');
select common_t.raises('未ログインは、メンバー一覧を取れない', 'select * from get_group_members()', 'permission denied');

-- =====================================================================
-- 2. グループを作る(create_group)
-- =====================================================================
:as_mom
select common_t.eq('ママは、グループを作れる(作った人がメンバーになる)',
  common_t.count('select * from create_group()'), 1::bigint);
select common_t.raises('すでに所属していると、もう1つは作れない', 'select create_group()', 'already_in_group');
select common_t.eq('ママには、自分のグループが見える', common_t.count('select * from groups'), 1::bigint);
:as_outsider
select common_t.eq('別の家族の人も、自分のグループを作れる', common_t.count('select * from create_group()'), 1::bigint);
:as_solo
select common_t.raises('グループへ、直接は入れない(招待コードを通す)',
  format($$insert into group_members (group_id, user_id) values ((select id from groups limit 1), %L)$$, :solo), 'row-level security');
select common_t.raises('ほかの人の名前で、グループの行を作れない',
  format($$insert into groups (created_by) values (%L)$$, :mom), 'row-level security');

:as_postgres
select set_config('common_t.group_a', (select group_id::text from group_members where user_id = :mom), true);
select set_config('common_t.group_b', (select group_id::text from group_members where user_id = :outsider), true);

-- =====================================================================
-- 3. 招待コード(group_invites・redeem_group_invite)
-- =====================================================================
:as_mom
select common_t.eq('ママは、自分のグループの招待コードを作れる',
  common_t.count($$insert into group_invites (group_id, code, created_by) values (current_setting('common_t.group_a')::uuid, 'CODEAAAA', auth.uid()) returning 1$$), 1::bigint);
select common_t.raises('有効期限は24時間まで',
  $$insert into group_invites (group_id, code, created_by, expires_at) values (current_setting('common_t.group_a')::uuid, 'CODELONG', auth.uid(), now() + interval '3 days')$$, 'row-level security');
select common_t.raises('ほかの人の名前で、招待コードを作れない',
  format($$insert into group_invites (group_id, code, created_by) values (current_setting('common_t.group_a')::uuid, 'CODEXXXX', %L)$$, :dad), 'row-level security');
:as_outsider
select common_t.raises('別の家族の人は、家族Aの招待コードを作れない',
  $$insert into group_invites (group_id, code, created_by) values (current_setting('common_t.group_a')::uuid, 'CODEBBBB', auth.uid())$$, 'row-level security');
select common_t.eq('別の家族の人から、家族Aの招待コードは見えない', common_t.count($$select * from group_invites where code = 'CODEAAAA'$$), 0::bigint);
:as_dad
select common_t.eq('まだ入っていないパパからも、招待コードは見えない', common_t.count('select * from group_invites'), 0::bigint);
select common_t.eq('違うコードは、例外ではなく null(入れない)', (select redeem_group_invite('WRONGXXX')), null::uuid);
select common_t.eq('パパは、招待コードで家族Aに入れる', (select redeem_group_invite('CODEAAAA')), current_setting('common_t.group_a')::uuid);
select common_t.eq('使ったコードは、もう一度は使えない(null)', (select redeem_group_invite('CODEAAAA')), null::uuid);
select common_t.eq('パパから、招待コードが使用済みに見える', (select used_by from group_invites where code = 'CODEAAAA'), '22222222-2222-2222-2222-222222222222'::uuid);
:as_solo
select common_t.eq('使用済みのコードは、ほかの人も使えない', (select redeem_group_invite('CODEAAAA')), null::uuid);

-- 総当たり対策: 15分のあいだに5回合わないと、正しいコードでも15分は使えない。
:as_mom
select common_t.ok('(ママが、新しい招待コードを作る)',
  $$insert into group_invites (group_id, code, created_by) values (current_setting('common_t.group_a')::uuid, 'CODECCCC', auth.uid())$$);
:as_solo
select common_t.eq('合わないコードの2〜4回目も null', (select count(*) from (select redeem_group_invite('WRONG' || g) as r from generate_series(2, 4) g) t where r is null), 3::bigint);
select common_t.eq('合わないコードの5回目も null(ここで止まる)', (select redeem_group_invite('WRONG5XX')), null::uuid);
select common_t.raises('5回合わないと、正しいコードでも使えない', $$select redeem_group_invite('CODECCCC')$$, 'invite_locked');
select common_t.eq('失敗の回数の表は、利用者から読めない', common_t.count('select * from invite_redeem_attempts'), 0::bigint);
select common_t.denied('失敗の回数を、利用者が消せない', 'delete from invite_redeem_attempts returning 1');
:as_outsider
select common_t.raises('ほかのグループに入っている人は、正しいコードでも入れない', $$select redeem_group_invite('CODECCCC')$$, 'already_in_group');

-- =====================================================================
-- 4. グループとメンバーの見える範囲
-- =====================================================================
:as_dad
select common_t.eq('パパには、家族Aだけが見える', (select array_agg(id::text) from groups), array[current_setting('common_t.group_a')]);
select common_t.eq('パパには、家族Aのメンバー2人が見える', common_t.count('select * from group_members'), 2::bigint);
select common_t.eq('パパは、メンバー一覧(メールつき)を取れる',
  (select array_agg(email order by joined_at) from get_group_members()), array['mom@example.com', 'dad@example.com']);
select common_t.denied('パパは、ママをグループから外せない', format($$delete from group_members where user_id = %L returning 1$$, :mom));
select common_t.denied('グループの名前は、画面から変えられない(更新のポリシーが無い)', 'update groups set name = $q$x$q$ returning 1');
select common_t.denied('グループの行は、画面から消せない', 'delete from groups returning 1');
:as_outsider
select common_t.eq('別の家族の人には、自分のグループだけが見える', (select array_agg(id::text) from groups), array[current_setting('common_t.group_b')]);
select common_t.eq('別の家族の人には、家族Aのメンバーは見えない', common_t.count(format($$select * from group_members where user_id in (%L, %L)$$, :mom, :dad)), 0::bigint);
select common_t.eq('別の家族の人のメンバー一覧は、自分だけ', (select array_agg(email) from get_group_members()), array['outsider@example.com']);
select common_t.eq('ほかのグループかどうかの判定(is_fellow_group_member)', is_fellow_group_member(current_setting('common_t.group_a')::uuid), false);
:as_solo
select common_t.eq('グループに属さない人には、グループもメンバーも見えない', common_t.count('select * from groups') + common_t.count('select * from group_members'), 0::bigint);
:as_anon
select common_t.denied('未ログインは、グループを読めない', 'select 1 from groups');
select common_t.denied('未ログインは、メンバーを読めない', 'select 1 from group_members');
select common_t.denied('未ログインは、招待コードを読めない', 'select 1 from group_invites');

-- =====================================================================
-- 5. 子ども(children)
-- =====================================================================
:as_mom
select common_t.eq('ママは、子どもを登録できる',
  common_t.count($$insert into children (id, created_by, name) values ('aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 'はな') returning 1$$), 1::bigint);
select common_t.raises('ほかの人の名前で、子どもを登録できない',
  format($$insert into children (created_by, name) values (%L, 'x')$$, :dad), 'row-level security');
select common_t.raises('名前は50文字まで', $$insert into children (created_by, name) values (auth.uid(), repeat('あ', 51))$$, 'children_name_check');
:as_outsider
select common_t.eq('別の家族の人も、自分の子どもを登録できる',
  common_t.count($$insert into children (id, created_by, name) values ('bbbbbbbb-0000-0000-0000-000000000001', auth.uid(), 'けん') returning 1$$), 1::bigint);
select common_t.eq('別の家族の人から、家族Aの子どもは見えない', common_t.count($$select * from children where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$), 0::bigint);
select common_t.denied('別の家族の人は、家族Aの子どもを直せない', $$update children set name = 'x' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$);
select common_t.denied('別の家族の人は、家族Aの子どもを消せない', $$delete from children where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$);
:as_dad
select common_t.eq('パパ(同じ家族)には、ママが登録した子どもが見える', common_t.count('select * from children'), 1::bigint);
select common_t.eq('パパは、名前・誕生日・呼び名を直せる',
  common_t.count($$update children set name = 'はなこ', birth_date = '2020-04-01', nickname = 'はーちゃん' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select common_t.raises('パパは、登録した人を書き換えられない(列の権限)',
  format($$update children set created_by = %L where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, :dad), 'permission denied');
select common_t.raises('作った日時は書き換えられない(列の権限)',
  $$update children set created_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'permission denied');
select common_t.denied('パパは、ママが登録した子どもを消せない(消せるのは登録した人だけ)', $$delete from children where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$);
:as_anon
select common_t.denied('未ログインは、子どもを読めない', 'select 1 from children');
select common_t.denied('未ログインは、子どもを登録できない', $$insert into children (created_by, name) values (null, 'x') returning 1$$);

-- =====================================================================
-- 6. 子どもの顔写真(Storage: child-avatars)
-- =====================================================================
:as_postgres
select common_t.eq('顔写真のバケットは非公開', (select public from storage.buckets where id = 'child-avatars'), false);
:as_mom
select common_t.ok('ママは、自分のフォルダへ顔写真を送れる',
  $$insert into storage.objects (bucket_id, name) values ('child-avatars', '11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg')$$);
select common_t.raises('ほかの人のフォルダへは送れない',
  $$insert into storage.objects (bucket_id, name) values ('child-avatars', '22222222-2222-2222-2222-222222222222/x.jpg')$$, 'row-level security');
select common_t.eq('(ママが、はなの顔写真に設定する)',
  common_t.count($$update children set avatar_path = '11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_outsider
select common_t.ok('別の家族の人も、自分のフォルダへ送れる',
  $$insert into storage.objects (bucket_id, name) values ('child-avatars', '44444444-4444-4444-4444-444444444444/bbbbbbbb-0000-0000-0000-000000000001-p1.jpg')$$);
select common_t.eq('別の家族の人には、自分の写真だけが見える(はなの顔写真は見えない)',
  common_t.count($$select * from storage.objects where bucket_id = 'child-avatars'$$), 1::bigint);
select common_t.denied('別の家族の人は、はなの顔写真を消せない',
  $$delete from storage.objects where bucket_id = 'child-avatars' and name like '11111111-%' returning 1$$);
:as_dad
select common_t.eq('パパには、見られる子どもの顔写真だけが見える(別の家族の写真は見えない)',
  (select array_agg(name) from storage.objects where bucket_id = 'child-avatars'),
  array['11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg']);
:as_anon
select common_t.eq('未ログインでは、顔写真は見えない', common_t.count($$select * from storage.objects where bucket_id = 'child-avatars'$$), 0::bigint);
select common_t.raises('未ログインは、顔写真を送れない',
  $$insert into storage.objects (bucket_id, name) values ('child-avatars', 'x/y.jpg')$$, 'row-level security');

-- 顔写真の差し替え・子どもの削除で、古い写真のファイルが「消す予定」に入る(#492)。家族が送った写真は、端末からは消せない
-- (自分のフォルダではなく、差し替えた後は見られる子どもも使っていない)ので、Edge Function(cleanup-storage)が後で消す。
:as_postgres
select common_t.eq('顔写真を初めて設定しても、名前を直しても、消す予定には入らない', (select count(*) from storage_cleanup_queue), 0::bigint);
:as_dad
select common_t.ok('(パパが、自分のフォルダへ新しい顔写真を送る)',
  $$insert into storage.objects (bucket_id, name) values ('child-avatars', '22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000001-p2.jpg')$$);
select common_t.eq('パパは、ママが送った顔写真を、自分の写真に差し替えられる',
  common_t.count($$update children set avatar_path = '22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000001-p2.jpg' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_postgres
select common_t.eq('差し替える前の顔写真(ママのフォルダ)が、消す予定に入る',
  (select array_agg(bucket || ':' || path) from storage_cleanup_queue),
  array['child-avatars:11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg']);
update storage_cleanup_queue set created_at = now() - interval '1 day', attempts = 3;
:as_dad
select common_t.eq('(パパが、いったん前の顔写真に戻して、また差し替える)',
  common_t.count($$update children set avatar_path = '11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$)
  + common_t.count($$update children set avatar_path = '22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000001-p2.jpg' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$), 2::bigint);
:as_postgres
select common_t.eq('同じパスがもう一度入っても1行のまま、登録の時刻と失敗の回数は新しくなる',
  (select array_agg(format('%s:%s', path, attempts) order by path) from storage_cleanup_queue where created_at > now() - interval '1 minute'),
  array['11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-0000-0000-000000000001-p1.jpg:0', '22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000001-p2.jpg:0']);
delete from storage_cleanup_queue;
:as_dad
select common_t.eq('(パパが、顔写真つきで子どもを登録する)',
  common_t.count($$insert into children (id, created_by, name, avatar_path) values ('aaaaaaaa-0000-0000-0000-000000000002', auth.uid(), 'たろう', '22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000002-p1.jpg') returning 1$$), 1::bigint);
select common_t.eq('パパは、自分が登録した子どもを消せる',
  common_t.count($$delete from children where id = 'aaaaaaaa-0000-0000-0000-000000000002' returning 1$$), 1::bigint);
:as_postgres
select common_t.eq('消した子どもの顔写真が、消す予定に入る',
  (select array_agg(bucket || ':' || path) from storage_cleanup_queue),
  array['child-avatars:22222222-2222-2222-2222-222222222222/aaaaaaaa-0000-0000-0000-000000000002-p1.jpg']);
:as_dad
select common_t.denied('利用者は、消す予定の表を読めない', 'select * from storage_cleanup_queue');
select common_t.raises('利用者は、消す予定の表に書けない',
  $$insert into storage_cleanup_queue (bucket, path) values ('child-avatars', '11111111-1111-1111-1111-111111111111/x.jpg')$$, 'permission denied');
select common_t.raises('利用者は、消す予定を直せない', $$update storage_cleanup_queue set attempts = 0$$, 'permission denied');
select common_t.raises('利用者は、消す予定を消せない', $$delete from storage_cleanup_queue$$, 'permission denied');
:as_anon
select common_t.denied('未ログインは、消す予定の表を読めない', 'select * from storage_cleanup_queue');
select common_t.raises('未ログインは、消す予定の表に書けない',
  $$insert into storage_cleanup_queue (bucket, path) values ('child-avatars', 'x/y.jpg')$$, 'permission denied');
:as_postgres
select common_t.eq('消す予定の表は RLS が有効で、ポリシーが無い(サーバー専用)',
  (select relrowsecurity from pg_class where oid = 'storage_cleanup_queue'::regclass)
  and not exists (select 1 from pg_policies where tablename = 'storage_cleanup_queue'), true);

-- ログインの引き継ぎのコード(#489): サーバー専用。利用者・未ログインからは読めない・書けない。
:as_postgres
insert into session_handoff_codes (code_hash, user_id, expires_at)
values ('0000000000000000000000000000000000000000000000000000000000000001', '22222222-2222-2222-2222-222222222222', now() + interval '2 minutes');
:as_dad
select common_t.denied('利用者は、引き継ぎのコードの表を読めない(自分の行も)', 'select * from session_handoff_codes');
select common_t.raises('利用者は、引き継ぎのコードを作れない',
  $$insert into session_handoff_codes (code_hash, user_id, expires_at) values ('x', auth.uid(), now() + interval '1 hour')$$, 'permission denied');
select common_t.raises('利用者は、引き継ぎのコードを使用済みから戻せない', $$update session_handoff_codes set used_at = null$$, 'permission denied');
select common_t.raises('利用者は、引き継ぎのコードを消せない', $$delete from session_handoff_codes$$, 'permission denied');
:as_anon
select common_t.denied('未ログインは、引き継ぎのコードの表を読めない', 'select * from session_handoff_codes');
select common_t.raises('未ログインは、引き継ぎのコードを作れない',
  $$insert into session_handoff_codes (code_hash, user_id, expires_at) values ('y', '22222222-2222-2222-2222-222222222222', now() + interval '1 hour')$$, 'permission denied');
:as_postgres
select common_t.eq('引き継ぎのコードの表は RLS が有効で、ポリシーが無い(サーバー専用)',
  (select relrowsecurity from pg_class where oid = 'session_handoff_codes'::regclass)
  and not exists (select 1 from pg_policies where tablename = 'session_handoff_codes'), true);
delete from session_handoff_codes;

-- =====================================================================
-- 7. 朝の記録(records)と「読んだ」・ひとこと
-- =====================================================================
:as_mom
select common_t.eq('ママは、自分の記録を作れる(見られる子どもを指定して)',
  common_t.count($$insert into records (id, user_id, record_date, outcome, child_id) values ('cccccccc-0000-0000-0000-000000000001', auth.uid(), '2026-12-01', 'smooth', 'aaaaaaaa-0000-0000-0000-000000000001') returning 1$$), 1::bigint);
select common_t.raises('ほかの人の名前で記録は作れない',
  format($$insert into records (user_id, record_date) values (%L, '2026-12-01')$$, :dad), 'row-level security');
select common_t.raises('見られない子ども(別の家族の子ども)を記録に付けられない',
  $$insert into records (user_id, record_date, child_id) values (auth.uid(), '2026-12-02', 'bbbbbbbb-0000-0000-0000-000000000001')$$, 'child_not_accessible');
select common_t.raises('記録の子どもを、見られない子どもへ付け替えられない',
  $$update records set child_id = 'bbbbbbbb-0000-0000-0000-000000000001' where id = 'cccccccc-0000-0000-0000-000000000001'$$, 'child_not_accessible');
:as_dad
select common_t.eq('パパ(同じ家族)は、ママの記録を読める', common_t.count('select * from records'), 1::bigint);
select common_t.denied('パパは、ママの記録を直せない', $$update records set memo = 'x' returning 1$$);
select common_t.denied('パパは、ママの記録を消せない', 'delete from records returning 1');
select common_t.eq('パパは、ママの記録に「読んだ」を付けられる',
  common_t.count($$insert into record_reads (record_id, user_id) values ('cccccccc-0000-0000-0000-000000000001', auth.uid()) returning 1$$), 1::bigint);
select common_t.eq('パパは、ママの記録にひとことを書ける',
  common_t.count($$insert into record_comments (record_id, user_id, body) values ('cccccccc-0000-0000-0000-000000000001', auth.uid(), 'おつかれさま') returning 1$$), 1::bigint);
select common_t.raises('ほかの人の名前で「読んだ」は付けられない',
  format($$insert into record_reads (record_id, user_id) values ('cccccccc-0000-0000-0000-000000000001', %L)$$, :mom), 'row-level security');
:as_mom
select common_t.eq('ママには、パパのひとことが見える', common_t.count('select * from record_comments'), 1::bigint);
select common_t.denied('ママは、パパのひとことを直せない', $$update record_comments set body = 'x' returning 1$$);
select common_t.denied('ママは、パパのひとことを消せない', 'delete from record_comments returning 1');
:as_outsider
select common_t.eq('別の家族の人には、家族Aの記録が見えない', common_t.count('select * from records'), 0::bigint);
select common_t.eq('別の家族の人には、家族Aの「読んだ」・ひとことが見えない',
  common_t.count('select * from record_reads') + common_t.count('select * from record_comments'), 0::bigint);
select common_t.raises('別の家族の人は、家族Aの記録にひとことを書けない',
  $$insert into record_comments (record_id, user_id, body) values ('cccccccc-0000-0000-0000-000000000001', auth.uid(), 'x')$$, 'row-level security');
select common_t.raises('別の家族の人は、家族Aの記録に「読んだ」を付けられない',
  $$insert into record_reads (record_id, user_id) values ('cccccccc-0000-0000-0000-000000000001', auth.uid())$$, 'row-level security');
:as_anon
select common_t.denied('未ログインは、記録を読めない', 'select 1 from records');

-- =====================================================================
-- 8. 試したこと・検討事項(morning_rules・morning_concerns)
-- =====================================================================
:as_mom
select common_t.eq('ママは、試したことを登録できる',
  common_t.count($$insert into morning_rules (id, user_id, title, started_on) values ('dddddddd-0000-0000-0000-000000000001', auth.uid(), '早寝', '2026-12-01') returning 1$$), 1::bigint);
select common_t.eq('ママは、検討事項を登録できる',
  common_t.count($$insert into morning_concerns (id, user_id, title) values ('dddddddd-0000-0000-0000-000000000002', auth.uid(), '朝ごはん') returning 1$$), 1::bigint);
:as_dad
select common_t.eq('パパ(同じ家族)は、試したことを終わりにできる',
  common_t.count($$update morning_rules set ended_on = '2026-12-10' returning 1$$), 1::bigint);
select common_t.eq('パパは、検討事項を解決済みにできる',
  common_t.count($$update morning_concerns set resolved_at = now() returning 1$$), 1::bigint);
select common_t.raises('作った人(user_id)は書き換えられない',
  format($$update morning_rules set user_id = %L$$, :dad), 'owner_change_not_allowed');
:as_outsider
select common_t.eq('別の家族の人には、試したこと・検討事項が見えない',
  common_t.count('select * from morning_rules') + common_t.count('select * from morning_concerns'), 0::bigint);
select common_t.denied('別の家族の人は、試したことを消せない', 'delete from morning_rules returning 1');

-- =====================================================================
-- 9. 通知の購読・設定(本人だけ)
-- =====================================================================
:as_mom
select common_t.eq('ママは、自分の通知の購読を登録できる',
  common_t.count($$insert into push_subscriptions (user_id, endpoint, p256dh, auth_key) values (auth.uid(), 'https://push.example/mom', 'p', 'a') returning 1$$), 1::bigint);
select common_t.eq('ママは、自分の通知の設定を保存できる',
  common_t.count($$insert into notification_settings (user_id) values (auth.uid()) returning 1$$), 1::bigint);
select common_t.raises('ほかの人の購読は登録できない',
  format($$insert into push_subscriptions (user_id, endpoint, p256dh, auth_key) values (%L, 'https://push.example/x', 'p', 'a')$$, :dad), 'row-level security');
:as_dad
select common_t.eq('パパ(同じ家族)にも、ママの購読・設定は見えない',
  common_t.count('select * from push_subscriptions') + common_t.count('select * from notification_settings'), 0::bigint);
select common_t.denied('パパは、ママの設定を直せない', 'update notification_settings set enabled = false returning 1');
select common_t.denied('パパは、ママの購読を消せない', 'delete from push_subscriptions returning 1');
:as_anon
select common_t.denied('未ログインは、購読を読めない', 'select 1 from push_subscriptions');

-- =====================================================================
-- 10. エラーの記録・計測(書き込みだけ)と、サーバー専用の表・集計
-- =====================================================================
:as_anon
select common_t.eq('未ログインでも、エラーを送れる(user_id は空)',
  common_t.count($$insert into client_errors (app, source, message, client_ts) values ('asa', 'window-error', 'x', now()) returning 1$$), 1::bigint);
select common_t.raises('未ログインは、ほかの人の名前でエラーを送れない',
  format($$insert into client_errors (user_id, app, source, message, client_ts) values (%L, 'asa', 'window-error', 'x', now())$$, :mom), 'row-level security');
select common_t.denied('未ログインは、エラーの記録を読めない', 'select 1 from client_errors');
:as_mom
select common_t.ok('ログインした利用者は、自分のエラーを送れる',
  $$insert into client_errors (user_id, app, source, message, client_ts) values (auth.uid(), 'asa', 'sync-failure', 'x', now())$$);
select common_t.raises('ログインした利用者も、ほかの人の名前でエラーを送れない',
  format($$insert into client_errors (user_id, app, source, message, client_ts) values (%L, 'asa', 'window-error', 'x', now())$$, :dad), 'row-level security');
select common_t.raises('エラーの文言は1000文字まで',
  $$insert into client_errors (app, source, message, client_ts) values ('asa', 'window-error', repeat('x', 1001), now())$$, 'check');
select common_t.eq('ログインした利用者も、エラーの記録は読めない', common_t.count('select * from client_errors'), 0::bigint);
select common_t.ok('計測のイベントは、自分の分を送れる',
  $$insert into analytics_events (user_id, event_name, client_ts) values (auth.uid(), 'record_saved', now())$$);
select common_t.raises('計測のイベントは、ほかの人の名前で送れない',
  format($$insert into analytics_events (user_id, event_name, client_ts) values (%L, 'record_saved', now())$$, :dad), 'row-level security');
select common_t.eq('計測のイベントは、読めない', common_t.count('select * from analytics_events'), 0::bigint);
select common_t.raises('リマインドの送信済みの記録(サーバー専用)は、読めない', 'select * from reminder_deliveries', 'permission denied');
select common_t.raises('エラーの集計(ダッシュボード専用)は、読めない', 'select * from client_errors_summary_7d', 'permission denied');
select common_t.raises('計測の集計(ダッシュボード専用)は、読めない', 'select * from analytics_step_funnel_daily', 'permission denied');
select common_t.raises('掃除の関数は、利用者から呼べない', 'select * from cleanup_old_logs()', 'permission denied');
select common_t.raises('空のグループの掃除の関数は、利用者から呼べない', 'select * from cleanup_empty_groups_and_invites()', 'permission denied');
select common_t.raises('エラーの件数の上限のトリガー関数は、直接は呼べない', 'select client_errors_enforce_cap()', 'permission denied');
:as_anon
select common_t.raises('未ログインも、掃除の関数を呼べない', 'select * from cleanup_old_logs()', 'permission denied');

-- 件数の上限(20,000件)に達すると、未ログインからの送信も止まる(トリガーは、送った人の実行権が無くても動く)。
:as_postgres
insert into client_errors (app, source, message, client_ts)
  select 'asa', 'window-error', 'fill', now() from generate_series(1, 20000 - (select count(*) from client_errors));
:as_anon
select common_t.raises('上限に達すると、エラーを送れない',
  $$insert into client_errors (app, source, message, client_ts) values ('asa', 'window-error', 'x', now())$$, 'client_errors is full');
:as_postgres
delete from client_errors where message = 'fill';

-- =====================================================================
-- 10b. 家族に見せる呼び名(user_profiles。#545)
-- =====================================================================
-- この時点で、ママとパパは家族A、outsider は家族B、solo はどの家族にも入っていない。
:as_mom
select common_t.eq('本人は、自分の呼び名を登録できる',
  common_t.count($$insert into user_profiles (display_name) values ('ママ') returning 1$$), 1::bigint);
select common_t.eq('本人は、自分の呼び名を直せる',
  common_t.count($$update user_profiles set display_name = 'おかあさん' where user_id = auth.uid() returning 1$$), 1::bigint);
select common_t.raises('ほかの人の呼び名として登録することはできない',
  format($$insert into user_profiles (user_id, display_name) values (%L, 'なりすまし')$$, :dad), 'row-level security');
select common_t.raises('呼び名は20文字まで',
  $$update user_profiles set display_name = repeat('あ', 21) where user_id = auth.uid()$$, 'check constraint');
select common_t.raises('空白だけの呼び名は登録できない',
  $$update user_profiles set display_name = '   ' where user_id = auth.uid()$$, 'check constraint');
select common_t.raises('user_id は書き換えられない',
  format($$update user_profiles set user_id = %L where user_id = auth.uid()$$, :solo), 'permission denied');
:as_dad
select common_t.ok('パパも自分の呼び名を登録できる', $$insert into user_profiles (display_name) values ('パパ')$$);
select common_t.eq('同じ家族のパパには、ママの呼び名が見える',
  (select display_name from user_profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'おかあさん');
select common_t.denied('パパは、ママの呼び名を書き換えられない',
  format($$update user_profiles set display_name = 'x' where user_id = %L returning 1$$, :mom));
select common_t.denied('パパは、ママの呼び名を消せない',
  format($$delete from user_profiles where user_id = %L returning 1$$, :mom));
:as_outsider
select common_t.ok('別の家族の人も、自分の呼び名を登録できる', $$insert into user_profiles (display_name) values ('よその人')$$);
select common_t.eq('別の家族の人には、家族Aの呼び名は見えない(自分のものだけ)', common_t.count('select * from user_profiles'), 1::bigint);
:as_mom
select common_t.eq('ママには、別の家族の人の呼び名は見えない', common_t.count('select * from user_profiles'), 2::bigint);
:as_solo
select common_t.eq('家族に入っていない人には、ほかの人の呼び名は見えない', common_t.count('select * from user_profiles'), 0::bigint);
:as_anon
select common_t.denied('未ログインは、呼び名を読めない', 'select * from user_profiles');
:as_postgres
select common_t.eq('呼び名を直すと、更新日時が新しくなる',
  (select updated_at >= created_at from user_profiles where user_id = '11111111-1111-1111-1111-111111111111'), true);

-- =====================================================================
-- 11. 家族を抜ける・退会する
-- =====================================================================
-- ママが抜けると、ママが登録した子どもは、残ったパパへ移る(残った家族から見え続ける)。
:as_mom
select common_t.eq('ママは、自分でグループを抜けられる', common_t.count(format($$delete from group_members where user_id = %L returning 1$$, :mom)), 1::bigint);
select common_t.eq('抜けたママには、もう家族Aの記録・メンバーは見えない', common_t.count('select * from group_members'), 0::bigint);
:as_postgres
select common_t.eq('ママが登録した子どもは、残ったパパへ移る',
  (select created_by from children where id = 'aaaaaaaa-0000-0000-0000-000000000001'), '22222222-2222-2222-2222-222222222222'::uuid);
:as_dad
select common_t.eq('パパには、子どもが見え続ける', common_t.count('select * from children'), 1::bigint);
select common_t.eq('パパには、抜けたママの記録は見えない', common_t.count('select * from records'), 0::bigint);

-- 退会(auth.users の削除)で、作ったグループ・発行した招待コードの記録は残り、作成者の欄だけ空になる。
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select common_t.eq('退会しても、グループは残る(作成者は空になる)',
  (select created_by from groups where id = current_setting('common_t.group_a')::uuid), null::uuid);
select common_t.eq('退会した人の記録は消える', (select count(*) from records where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select common_t.eq('退会した人の呼び名は消える', (select count(*) from user_profiles where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select common_t.eq('退会した人が発行した招待コードは残る(発行者は空になる)',
  (select count(*) from group_invites where code = 'CODEAAAA' and created_by is null), 1::bigint);

\o
\echo 'common (root schema) RLS tests: all passed'
rollback;
