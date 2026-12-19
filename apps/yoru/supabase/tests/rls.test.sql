-- よるノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-yoru.yml。#491)。お酒ノートの supabase/tests/rls.test.sql と同じ書き方。
-- よるノートの表(evening_*)に加え、よるノートが使う連絡メモ(共通表の liaison_memo_*)も確かめる。
--
-- 前提: ルートの supabase/ci/supabase-stub.sql → ルートの supabase/schema.sql(共通表の正)→ supabase/schema.sql を適用済みの DB。
-- 全体を1つのトランザクションで実行し、最後に rollback する(DB に何も残さない)。
-- 利用者の切り替えは、PostgREST と同じく「JWT の sub を設定して authenticated ロールになる」ことで再現する
-- (下の :as_xxx)。失敗すると FAIL: ... の例外で止まる(psql -v ON_ERROR_STOP=1 で実行すること)。
--
-- 登場人物
--   家族A: ママ(mom)/ パパ(dad)。ママが「はな」を登録している
--   家族B: 別の家族の人(outsider)。ひとりだけの家族で、「けん」を登録している
--   ひとり(solo): グループに属さない
--   未ログイン(anon)

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- テスト用の補助(トランザクションごと消える)
-- ---------------------------------------------------------------------
create schema yoru_t;
grant usage on schema yoru_t to anon, authenticated;

create function yoru_t.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function yoru_t.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function yoru_t.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function yoru_t.raises(label text, sql text, pattern text) returns void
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
create function yoru_t.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := yoru_t.count(sql);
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

-- 家族(グループ)と子どもは、あさノートなどの画面で作られている前提で、直接用意する。
insert into groups (id, name, created_by) values
  ('cccccccc-0000-0000-0000-00000000000a', '家族A', :mom), ('cccccccc-0000-0000-0000-00000000000b', '家族B', :outsider);
insert into group_members (group_id, user_id, joined_at) values
  ('cccccccc-0000-0000-0000-00000000000a', :mom, '2025-01-01 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000a', :dad, '2025-01-02 09:00+09'),
  ('cccccccc-0000-0000-0000-00000000000b', :outsider, '2025-01-01 09:00+09');
insert into children (id, created_by, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', :mom, 'はな'),
  ('bbbbbbbb-0000-0000-0000-000000000001', :outsider, 'けん');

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
-- 1. 関数の実行権限・search_path(共通表の正とよるノートを合わせて)
-- =====================================================================
:as_postgres
select yoru_t.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select yoru_t.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');
-- 写真の枚数の上限は、同時に足されても超えないよう、親の記録をロックしてから数える(ほかのアプリと同じ形。#495)。
select yoru_t.eq('写真の枚数の上限のトリガーは、親の記録をロックしてから数える',
  pg_get_functiondef('enforce_evening_photo_limit()'::regprocedure) ~* 'from evening_records where id = new\.record_id for no key update', true);

-- =====================================================================
-- 2. 夜の記録(evening_records)
-- =====================================================================
:as_mom
select yoru_t.eq('ママは、自分の記録を作れる(見られる子どもを指定して)',
  yoru_t.count($$insert into evening_records (id, user_id, record_date, outcome, child_id) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid(), '2026-12-01', 'calm', 'aaaaaaaa-0000-0000-0000-000000000001') returning 1$$), 1::bigint);
select yoru_t.raises('ほかの人の名前で記録は作れない',
  format($$insert into evening_records (user_id, record_date) values (%L, '2026-12-01')$$, :dad), 'row-level security');
select yoru_t.raises('見られない子ども(別の家族の子ども)を記録に付けられない',
  $$insert into evening_records (user_id, record_date, child_id) values (auth.uid(), '2026-12-02', 'bbbbbbbb-0000-0000-0000-000000000001')$$, 'child_not_accessible');
select yoru_t.raises('記録の子どもを、見られない子どもへ付け替えられない',
  $$update evening_records set child_id = 'bbbbbbbb-0000-0000-0000-000000000001' where id = 'eeeeeeee-0000-0000-0000-000000000001'$$, 'child_not_accessible');
select yoru_t.raises('様子は3つだけ',
  $$insert into evening_records (user_id, record_date, outcome) values (auth.uid(), '2026-12-03', 'happy')$$, 'outcome_check');
select yoru_t.ok('同じ記録を送り直しても(upsert)、失敗しない',
  $$insert into evening_records (id, user_id, record_date, outcome, child_id, memo) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid(), '2026-12-01', 'calm', 'aaaaaaaa-0000-0000-0000-000000000001', 'おだやか')
    on conflict (id) do update set memo = excluded.memo$$);
:as_dad
select yoru_t.eq('パパ(同じ家族)は、ママの記録を読める', yoru_t.count('select * from evening_records'), 1::bigint);
select yoru_t.denied('パパは、ママの記録を直せない', $$update evening_records set memo = 'x' returning 1$$);
select yoru_t.denied('パパは、ママの記録を消せない', 'delete from evening_records returning 1');
select yoru_t.eq('パパも、家族の子どもを付けて自分の記録を作れる',
  yoru_t.count($$insert into evening_records (id, user_id, record_date, child_id) values ('eeeeeeee-0000-0000-0000-000000000002', auth.uid(), '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001') returning 1$$), 1::bigint);
:as_outsider
select yoru_t.eq('別の家族の人には、家族Aの記録が見えない', yoru_t.count('select * from evening_records'), 0::bigint);
select yoru_t.denied('別の家族の人は、家族Aの記録を消せない', 'delete from evening_records returning 1');
:as_solo
select yoru_t.eq('グループに属さない人にも、見えない', yoru_t.count('select * from evening_records'), 0::bigint);
:as_anon
select yoru_t.denied('未ログインは、記録を読めない', 'select 1 from evening_records');
select yoru_t.denied('未ログインは、記録を作れない', $$insert into evening_records (user_id, record_date) values (null, '2026-12-01') returning 1$$);

-- =====================================================================
-- 3. 写真(evening_photos)と、その実体(Storage: evening-photos)
-- =====================================================================
:as_postgres
select yoru_t.eq('写真のバケットは非公開', (select public from storage.buckets where id = 'evening-photos'), false);

:as_mom
select yoru_t.ok('(ママが、写真の無い記録をもう1つ作る)',
  $$insert into evening_records (id, user_id, record_date) values ('eeeeeeee-0000-0000-0000-000000000003', auth.uid(), '2026-12-02')$$);
select yoru_t.eq('ママは、自分のフォルダへ写真を送れる',
  yoru_t.count($$insert into storage.objects (bucket_id, name) values
    ('evening-photos', '11111111-1111-1111-1111-111111111111/eeeeeeee-0000-0000-0000-000000000001/f0000000-0000-0000-0000-000000000001.jpg') returning 1$$), 1::bigint);
select yoru_t.raises('ほかの人のフォルダへは送れない',
  $$insert into storage.objects (bucket_id, name) values ('evening-photos', '22222222-2222-2222-2222-222222222222/x/y.jpg')$$, 'row-level security');
select yoru_t.denied('送った写真は、上書きできない(更新のポリシーが無い)',
  $$update storage.objects set name = name where bucket_id = 'evening-photos' returning 1$$);
select yoru_t.eq('ママは、自分の記録に写真を5枚まで付けられる',
  yoru_t.count($$insert into evening_photos (id, record_id, user_id, storage_path)
    select ('f0000000-0000-0000-0000-00000000000' || g)::uuid, 'eeeeeeee-0000-0000-0000-000000000001', auth.uid(), '11111111-1111-1111-1111-111111111111/eeeeeeee-0000-0000-0000-000000000001/f' || g || '.jpg'
    from generate_series(1, 5) g returning 1$$), 5::bigint);
select yoru_t.raises('6枚目は付けられない',
  $$insert into evening_photos (record_id, user_id, storage_path) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid(), 'x.jpg')$$, 'photo_limit_exceeded');
-- 送り直し(同じ id の写真がもうある)は、上限ではなく「もうある」(主キーの重複)として断られる。端末はこれを、送れていたと扱う。
select yoru_t.raises('同じ写真を送り直すと、重複として断られる(上限の数え直しにならない)',
  $$insert into evening_photos (id, record_id, user_id, storage_path) values ('f0000000-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000001', auth.uid(), 'x.jpg')$$, 'duplicate key');
select yoru_t.eq('すでにある写真の送り直しは、何もせずに済ませられる(更新の権限は要らない)',
  yoru_t.count($$insert into evening_photos (id, record_id, user_id, storage_path) values ('f0000000-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000001', auth.uid(), 'x.jpg')
    on conflict (id) do nothing returning 1$$), 0::bigint);
select yoru_t.denied('写真の行は、書き換えられない(更新のポリシーが無い)', $$update evening_photos set storage_path = 'x.jpg' returning 1$$);

:as_dad
select yoru_t.eq('パパ(同じ家族)には、ママの写真の行が見える', yoru_t.count('select * from evening_photos'), 5::bigint);
select yoru_t.eq('パパには、ママの写真の実体も見える', yoru_t.count($$select * from storage.objects where bucket_id = 'evening-photos'$$), 1::bigint);
select yoru_t.raises('パパは、ママの記録に写真を付けられない',
  $$insert into evening_photos (record_id, user_id, storage_path) values ('eeeeeeee-0000-0000-0000-000000000003', auth.uid(), 'x.jpg')$$, 'row-level security');
select yoru_t.denied('パパは、ママの写真の行を消せない', 'delete from evening_photos returning 1');
select yoru_t.denied('パパは、ママの写真の実体を消せない', $$delete from storage.objects where bucket_id = 'evening-photos' returning 1$$);
select yoru_t.raises('パパは、ママのフォルダへ写真を送れない',
  $$insert into storage.objects (bucket_id, name) values ('evening-photos', '11111111-1111-1111-1111-111111111111/dad.jpg')$$, 'row-level security');
:as_outsider
select yoru_t.eq('別の家族の人には、写真の行も実体も見えない',
  yoru_t.count('select * from evening_photos') + yoru_t.count($$select * from storage.objects where bucket_id = 'evening-photos'$$), 0::bigint);
select yoru_t.raises('別の家族の人は、家族Aの記録に写真を付けられない',
  $$insert into evening_photos (record_id, user_id, storage_path) values ('eeeeeeee-0000-0000-0000-000000000003', auth.uid(), 'x.jpg')$$, 'row-level security');
:as_anon
select yoru_t.eq('未ログインでは、写真の実体は見えない', yoru_t.count($$select * from storage.objects where bucket_id = 'evening-photos'$$), 0::bigint);
select yoru_t.denied('未ログインは、写真の行を読めない', 'select 1 from evening_photos');

:as_mom
select yoru_t.eq('ママは、自分の写真の行を消せる', yoru_t.count($$delete from evening_photos where id = 'f0000000-0000-0000-0000-000000000005' returning 1$$), 1::bigint);
:as_postgres
select yoru_t.eq('写真の行を消すと、写真の実体が消す予定に入る(#492)',
  (select array_agg(bucket || ':' || path) from storage_cleanup_queue),
  array['evening-photos:11111111-1111-1111-1111-111111111111/eeeeeeee-0000-0000-0000-000000000001/f5.jpg']);
:as_mom
select yoru_t.eq('ママは、自分の写真の実体を消せる', yoru_t.count($$delete from storage.objects where bucket_id = 'evening-photos' returning 1$$), 1::bigint);

-- =====================================================================
-- 4. 「読んだ」とひとこと(evening_record_reads・evening_record_comments)
-- =====================================================================
:as_dad
select yoru_t.eq('パパは、ママの記録に「読んだ」を付けられる',
  yoru_t.count($$insert into evening_record_reads (record_id, user_id) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid()) returning 1$$), 1::bigint);
select yoru_t.eq('パパは、ママの記録にひとことを書ける',
  yoru_t.count($$insert into evening_record_comments (record_id, user_id, body) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid(), 'おつかれさま') returning 1$$), 1::bigint);
select yoru_t.raises('ひとことは100文字まで',
  $$update evening_record_comments set body = repeat('あ', 101)$$, 'body_check');
select yoru_t.raises('ほかの人の名前で、ひとことは書けない',
  format($$insert into evening_record_comments (record_id, user_id, body) values ('eeeeeeee-0000-0000-0000-000000000002', %L, 'x')$$, :mom), 'row-level security');
:as_mom
select yoru_t.eq('ママには、パパのひとことが見える', yoru_t.count('select * from evening_record_comments'), 1::bigint);
select yoru_t.denied('ママは、パパのひとことを直せない', $$update evening_record_comments set body = 'x' returning 1$$);
select yoru_t.denied('ママは、パパのひとことを消せない', 'delete from evening_record_comments returning 1');
:as_outsider
select yoru_t.eq('別の家族の人には、「読んだ」・ひとことが見えない',
  yoru_t.count('select * from evening_record_reads') + yoru_t.count('select * from evening_record_comments'), 0::bigint);
select yoru_t.raises('別の家族の人は、家族Aの記録にひとことを書けない',
  $$insert into evening_record_comments (record_id, user_id, body) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid(), 'x')$$, 'row-level security');
select yoru_t.raises('別の家族の人は、家族Aの記録に「読んだ」を付けられない',
  $$insert into evening_record_reads (record_id, user_id) values ('eeeeeeee-0000-0000-0000-000000000001', auth.uid())$$, 'row-level security');

-- =====================================================================
-- 5. 試したこと・検討事項(evening_rules・evening_concerns)
-- =====================================================================
:as_mom
select yoru_t.eq('ママは、試したことを登録できる',
  yoru_t.count($$insert into evening_rules (user_id, title, started_on) values (auth.uid(), '20時にお風呂', '2026-12-01') returning 1$$), 1::bigint);
select yoru_t.eq('ママは、検討事項を登録できる',
  yoru_t.count($$insert into evening_concerns (user_id, title, child_id) values (auth.uid(), '宿題の時間', 'aaaaaaaa-0000-0000-0000-000000000001') returning 1$$), 1::bigint);
:as_dad
select yoru_t.eq('パパ(同じ家族)は、試したことを終わりにできる',
  yoru_t.count($$update evening_rules set ended_on = '2026-12-10' returning 1$$), 1::bigint);
select yoru_t.eq('パパは、検討事項を解決済みにできる', yoru_t.count('update evening_concerns set resolved_at = now() returning 1'), 1::bigint);
select yoru_t.raises('作った人(user_id)は書き換えられない', format($$update evening_concerns set user_id = %L$$, :dad), 'owner_change_not_allowed');
:as_outsider
select yoru_t.eq('別の家族の人には、試したこと・検討事項が見えない',
  yoru_t.count('select * from evening_rules') + yoru_t.count('select * from evening_concerns'), 0::bigint);
select yoru_t.denied('別の家族の人は、検討事項を直せない', 'update evening_concerns set resolved_at = null returning 1');

-- =====================================================================
-- 6. 通知の購読・設定(本人だけ)
-- =====================================================================
:as_mom
select yoru_t.eq('ママは、自分の購読を登録できる',
  yoru_t.count($$insert into evening_push_subscriptions (user_id, endpoint, p256dh, auth_key) values (auth.uid(), 'https://push.example/mom', 'p', 'a') returning 1$$), 1::bigint);
select yoru_t.eq('ママは、自分の通知の設定を保存できる',
  yoru_t.count($$insert into evening_notification_settings (user_id, notify_partner_record) values (auth.uid(), true) returning 1$$), 1::bigint);
select yoru_t.raises('ほかの人の設定は作れない',
  format($$insert into evening_notification_settings (user_id) values (%L)$$, :dad), 'row-level security');
:as_dad
select yoru_t.eq('パパ(同じ家族)にも、ママの購読・設定は見えない',
  yoru_t.count('select * from evening_push_subscriptions') + yoru_t.count('select * from evening_notification_settings'), 0::bigint);
select yoru_t.denied('パパは、ママの設定を直せない', 'update evening_notification_settings set enabled = false returning 1');
:as_anon
select yoru_t.denied('未ログインは、購読を読めない', 'select 1 from evening_push_subscriptions');

-- =====================================================================
-- 7. 連絡メモ(共通表の liaison_memo_settings・liaison_memos)
-- =====================================================================
:as_dad
select yoru_t.eq('パパ(子どもが見える人)は、連絡メモの設定を作れる',
  yoru_t.count($$insert into liaison_memo_settings (child_id, enabled, consented_by, consented_at) values ('aaaaaaaa-0000-0000-0000-000000000001', true, '11111111-1111-1111-1111-111111111111', '2000-01-01') returning 1$$), 1::bigint);
select yoru_t.eq('同意した人・日時は、操作した本人と今になる(送った値は使わない)',
  (select consented_by::text || (consented_at = now())::text from liaison_memo_settings), '22222222-2222-2222-2222-222222222222true');
:as_outsider
select yoru_t.eq('別の家族の人には、連絡メモの設定が見えない', yoru_t.count('select * from liaison_memo_settings'), 0::bigint);
select yoru_t.raises('別の家族の人は、家族Aの子どもの設定を作れない',
  $$insert into liaison_memo_settings (child_id) values ('aaaaaaaa-0000-0000-0000-000000000001')$$, 'row-level security|duplicate key');
select yoru_t.denied('別の家族の人は、家族Aの子どもの設定を直せない', 'update liaison_memo_settings set enabled = false returning 1');

-- 下書きの行は、サーバー(service role)だけが作る。
:as_postgres
insert into liaison_memos (id, child_id, due_date, status, draft_text)
  values ('99999999-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-03', 'generated', '下書き');
:as_mom
select yoru_t.eq('ママ(子どもが見える人)は、連絡メモの下書きを読める', yoru_t.count('select * from liaison_memos'), 1::bigint);
select yoru_t.eq('ママは、下書きを直せる', yoru_t.count($$update liaison_memos set edited_text = '直した下書き' returning 1$$), 1::bigint);
select yoru_t.raises('AI の下書きそのものは書き換えられない(列の権限)', $$update liaison_memos set draft_text = 'x'$$, 'permission denied');
select yoru_t.raises('状態は書き換えられない(列の権限)', $$update liaison_memos set status = 'failed'$$, 'permission denied');
select yoru_t.raises('下書きの行は、画面から作れない', $$insert into liaison_memos (child_id, due_date) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-10')$$, 'permission denied');
select yoru_t.raises('下書きの行は、画面から消せない', 'delete from liaison_memos', 'permission denied');
select yoru_t.eq('ママは、送ったことにできる',
  yoru_t.count($$update liaison_memos set final_text = '送った文', sent_at = '2000-01-01', sent_by = '22222222-2222-2222-2222-222222222222' returning 1$$), 1::bigint);
select yoru_t.eq('送った人・日時は、操作した本人と今になる(送った値は使わない)',
  (select sent_by::text || (sent_at = now())::text from liaison_memos), '11111111-1111-1111-1111-111111111111true');
:as_outsider
select yoru_t.eq('別の家族の人には、下書きが見えない', yoru_t.count('select * from liaison_memos'), 0::bigint);
select yoru_t.denied('別の家族の人は、下書きを直せない', $$update liaison_memos set edited_text = 'x' returning 1$$);
:as_anon
select yoru_t.denied('未ログインは、下書きを読めない', 'select 1 from liaison_memos');
select yoru_t.denied('未ログインは、連絡メモの設定を読めない', 'select 1 from liaison_memo_settings');

-- =====================================================================
-- 8. 家族を抜けたあと(見えなくなった子ども)
-- =====================================================================
:as_dad
select yoru_t.eq('パパは、家族Aを抜けられる', yoru_t.count(format($$delete from group_members where user_id = %L returning 1$$, :dad)), 1::bigint);
select yoru_t.eq('抜けたパパには、はなが見えない', yoru_t.count('select * from children'), 0::bigint);
select yoru_t.eq('抜けたパパには、ママの記録が見えない', yoru_t.count($$select * from evening_records where user_id = '11111111-1111-1111-1111-111111111111'$$), 0::bigint);
-- 端末は、子どもを変えずに記録を送り直す(upsert)。見えなくなった子どもの id が残っていても、断らない。
select yoru_t.ok('抜けた後も、自分の古い記録は(子どもを変えずに)送り直せる',
  $$insert into evening_records (id, user_id, record_date, child_id, memo) values ('eeeeeeee-0000-0000-0000-000000000002', auth.uid(), '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001', 'あとで書いた')
    on conflict (id) do update set memo = excluded.memo, child_id = excluded.child_id$$);
select yoru_t.raises('抜けた後に、見えない子どもで新しい記録は作れない',
  $$insert into evening_records (user_id, record_date, child_id) values (auth.uid(), '2026-12-04', 'aaaaaaaa-0000-0000-0000-000000000001')$$, 'child_not_accessible');

-- =====================================================================
-- 9. 退会
-- =====================================================================
:as_postgres
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select yoru_t.eq('退会した人の記録は消える', (select count(*) from evening_records where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select yoru_t.eq('退会した人の写真の行・ひとこと・設定は消える',
  (select count(*) from evening_photos where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from evening_notification_settings where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from evening_push_subscriptions where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select yoru_t.eq('ほかの人の記録は残る', (select count(*) from evening_records), 1::bigint);
select yoru_t.eq('退会で連鎖して消えた写真の行も、消す予定に入る(#492)',
  (select array_agg(path order by path) from storage_cleanup_queue where bucket = 'evening-photos'),
  (select array_agg('11111111-1111-1111-1111-111111111111/eeeeeeee-0000-0000-0000-000000000001/f' || g || '.jpg' order by g) from generate_series(1, 5) g));
:as_dad
select yoru_t.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select yoru_t.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('evening-photos', 'x.jpg')$$, 'permission denied');
:as_anon
select yoru_t.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');

\o
\echo 'yoru RLS tests: all passed'
rollback;
