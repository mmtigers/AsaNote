-- ゆめノートの権限(RLS・列の権限・Storage・トリガー)のテスト。素の Postgres で実行する
-- (scripts/test-db.sh、CI の ci-yume.yml)。かざるノートの supabase/tests/rls.test.sql と同じ書き方。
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
create schema ym_test;
grant usage on schema ym_test to anon, authenticated;

create function ym_test.eq(label text, actual anyelement, expected anyelement) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

-- select でも、returning 付きの insert / update / delete でも、行数を返す。
create function ym_test.count(sql text) returns bigint
language plpgsql as $$
declare
  n bigint;
begin
  execute 'with t as (' || sql || ') select count(*) from t' into n;
  return n;
end $$;

-- エラーにならずに実行できること。
create function ym_test.ok(label text, sql text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise exception 'FAIL: % (error: %)', label, sqlerrm;
  end;
  raise notice 'ok: %', label;
end $$;

create function ym_test.raises(label text, sql text, pattern text) returns void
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
create function ym_test.denied(label text, sql text) returns void
language plpgsql as $$
declare
  n bigint;
begin
  begin
    n := ym_test.count(sql);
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
select ym_test.eq('public の security definer 関数は、どれも未ログイン(anon)から実行できない',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), '');
select ym_test.eq('public の関数(拡張のものを除く)は、どれも search_path を固定している',
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by 1), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '');

-- =====================================================================
-- 1. 利用者ごとの設定(呼び名・生まれ年)
-- =====================================================================
:as_mom
select ym_test.eq('ママは、自分の呼び名と生まれ年を保存できる',
  ym_test.count($$insert into yume_user_settings (display_name, birth_year) values ('ママ', 1990) returning 1$$), 1::bigint);
select ym_test.eq('設定の持ち主(user_id)は、サーバーが自分にする', (select user_id::text from yume_user_settings), '11111111-1111-1111-1111-111111111111');
select ym_test.raises('ほかの人の設定は作れない',
  format($$insert into yume_user_settings (user_id, display_name) values (%L, 'x')$$, :dad), 'row-level security');
select ym_test.raises('呼び名は20文字まで', $$update yume_user_settings set display_name = repeat('あ', 21)$$, 'display_name_check');
select ym_test.raises('生まれ年は1900〜2100年', $$update yume_user_settings set birth_year = 1800$$, 'birth_year_check');
select ym_test.raises('設定の持ち主(user_id)は書き換えられない(列の権限)',
  format($$update yume_user_settings set user_id = %L$$, :dad), 'permission denied');

:as_dad
select ym_test.eq('パパは、同じ家族のママの呼び名・生まれ年を読める', (select display_name || birth_year from yume_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 'ママ1990');
select ym_test.denied('パパは、ママの設定を直せない(書けるのは本人だけ)', $$update yume_user_settings set display_name = 'x' returning 1$$);
select ym_test.denied('パパは、ママの設定を消せない', $$delete from yume_user_settings returning 1$$);
select ym_test.ok('パパも、自分の設定を保存できる', $$insert into yume_user_settings (display_name, birth_year) values ('パパ', 1988)$$);

:as_outsider
select ym_test.eq('別の家族の人から、家族Aの設定は見えない', ym_test.count('select * from yume_user_settings'), 0::bigint);
:as_solo
select ym_test.eq('ひとりで使う人から、ほかの人の設定は見えない', ym_test.count('select * from yume_user_settings'), 0::bigint);
:as_anon
select ym_test.eq('未ログインでは、設定は見えない', ym_test.count('select * from yume_user_settings'), 0::bigint);

-- =====================================================================
-- 2. ゆめを足す(insert)と、いつごろの組み合わせ
-- =====================================================================
:as_mom
select ym_test.eq('ママは、ゆめを足せる(年)',
  ym_test.count($$insert into yume_items (id, title, when_kind, when_year, balloon_color, emoji)
    values ('bbbbbbbb-0000-0000-0000-000000000001', '家族でハワイ', 'year', 2030, 'pink', '🌺') returning 1$$), 1::bigint);
select ym_test.eq('作った人(created_by)は、サーバーが自分にする', (select created_by::text from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000001'), '11111111-1111-1111-1111-111111111111');
select ym_test.eq('タイトルだけでも足せる(既定は「家族みんな」「未定」)',
  ym_test.count($$insert into yume_items (title) values ('いつかオーロラ') returning 1$$), 1::bigint);
select ym_test.eq('既定のラベルは family、時期は undecided、色と絵は null',
  (select label || '/' || when_kind || '/' || coalesce(balloon_color, 'null') || '/' || coalesce(emoji, 'null') from yume_items where title = 'いつかオーロラ'),
  'family/undecided/null/null');
select ym_test.raises('同じ id のゆめは二重に足せない(再試行しても1件)',
  $$insert into yume_items (id, title) values ('bbbbbbbb-0000-0000-0000-000000000001', 'x')$$, 'yume_items_pkey');
select ym_test.raises('ほかの人の名前では足せない',
  format($$insert into yume_items (title, created_by) values ('x', %L)$$, :dad), 'row-level security');
select ym_test.raises('タイトルは必須', $$insert into yume_items (title) values ('')$$, 'title_check');
select ym_test.raises('タイトルは100文字まで', format($$insert into yume_items (title) values (%L)$$, repeat('あ', 101)), 'title_check');
select ym_test.raises('メモは2000文字まで', format($$insert into yume_items (title, memo) values ('x', %L)$$, repeat('あ', 2001)), 'memo_check');
select ym_test.raises('誰の夢かは family / couple / self だけ', $$insert into yume_items (title, label) values ('x', 'kids')$$, 'label_check');
select ym_test.raises('風船の色は5色だけ', $$insert into yume_items (title, balloon_color) values ('x', 'red')$$, 'balloon_color_check');
select ym_test.raises('絵は16文字まで', format($$insert into yume_items (title, emoji) values ('x', %L)$$, repeat('a', 17)), 'emoji_check');
select ym_test.raises('種類が「年」なら、年が要る', $$insert into yume_items (title, when_kind) values ('x', 'year')$$, 'yume_items_when_check');
select ym_test.raises('種類が「年」なら、年齢は持たない', $$insert into yume_items (title, when_kind, when_year, when_age) values ('x', 'year', 2030, 10)$$, 'yume_items_when_check');
select ym_test.raises('種類が「年齢」なら、誰か(子どもか利用者)が要る', $$insert into yume_items (title, when_kind, when_age) values ('x', 'age', 10)$$, 'yume_items_when_check');
select ym_test.raises('種類が「年齢」の誰かは、1人だけ',
  format($$insert into yume_items (title, when_kind, when_age, when_child_id, when_user_id) values ('x', 'age', 10, %L, %L)$$, :hana, :mom), 'yume_items_when_check');
select ym_test.raises('種類が「きっかけ」なら、きっかけの文字が要る', $$insert into yume_items (title, when_kind) values ('x', 'trigger')$$, 'yume_items_when_check');
select ym_test.raises('きっかけは50文字まで', format($$insert into yume_items (title, when_kind, when_trigger) values ('x', 'trigger', %L)$$, repeat('あ', 51)), 'when_trigger_check');
select ym_test.raises('種類が「未定」なら、ほかの時期の列は持たない', $$insert into yume_items (title, when_kind, when_year) values ('x', 'undecided', 2030)$$, 'yume_items_when_check');
select ym_test.raises('叶った日が無いのに、感想だけは入れられない', $$insert into yume_items (title, fulfilled_note) values ('x', 'たのしかった')$$, 'yume_items_fulfilled_check');
select ym_test.ok('ママは、自分を相手にした年齢のゆめを足せる',
  format($$insert into yume_items (id, title, label, when_kind, when_age, when_user_id) values ('bbbbbbbb-0000-0000-0000-000000000005', '夫婦で世界一周', 'couple', 'age', 60, %L)$$, :mom));

:as_dad
select ym_test.eq('パパは、ママが登録した子どもを相手に、年齢のゆめを足せる(同じ家族)',
  ym_test.count(format($$insert into yume_items (id, title, when_kind, when_age, when_child_id)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'ディズニーランド', 'age', 10, %L) returning 1$$, :hana)), 1::bigint);
select ym_test.ok('パパは、おばあちゃん(同じ家族)を相手に、年齢のゆめを足せる',
  format($$insert into yume_items (id, title, when_kind, when_age, when_user_id) values ('bbbbbbbb-0000-0000-0000-000000000006', 'おばあちゃんの米寿のお祝い', 'age', 88, %L)$$, :gma));
select ym_test.ok('パパは、きっかけのゆめを足せる',
  $$insert into yume_items (id, title, when_kind, when_trigger) values ('bbbbbbbb-0000-0000-0000-000000000007', '食洗機を買う', 'trigger', 'ボーナスが入ったら')$$);

:as_solo
select ym_test.ok('ひとりで使う人も、ゆめを足せる',
  $$insert into yume_items (id, title, label) values ('bbbbbbbb-0000-0000-0000-000000000003', 'ひとり旅', 'self')$$);

:as_outsider
select ym_test.ok('別の家族の人も、自分のゆめを足せる',
  format($$insert into yume_items (id, title, when_kind, when_age, when_child_id) values ('bbbbbbbb-0000-0000-0000-000000000004', 'けんとキャンプ', 'age', 8, %L)$$, :ken));
select ym_test.raises('別の家族の子どもを、年齢の相手にできない',
  format($$insert into yume_items (title, when_kind, when_age, when_child_id) values ('x', 'age', 10, %L)$$, :hana), 'yume_when_target_not_accessible');
select ym_test.raises('別の家族の人を、年齢の相手にできない',
  format($$insert into yume_items (title, when_kind, when_age, when_user_id) values ('x', 'age', 60, %L)$$, :mom), 'yume_when_target_not_accessible');

:as_anon
select ym_test.raises('未ログインでは、ゆめを足せない', $$insert into yume_items (title) values ('x')$$, 'row-level security|permission denied|null value');

-- =====================================================================
-- 3. 見られる範囲(select)
-- =====================================================================
:as_dad
select ym_test.eq('パパには、家族A(ママ・パパ)のゆめが全部見える(誰の夢かのラベルに関係なく)', ym_test.count('select * from yume_items'), 6::bigint);
:as_gma
select ym_test.eq('おばあちゃんにも、家族Aのゆめが全部見える', ym_test.count('select * from yume_items'), 6::bigint);
:as_mom
select ym_test.eq('ママにも、家族Aのゆめが全部見える', ym_test.count('select * from yume_items'), 6::bigint);
:as_outsider
select ym_test.eq('別の家族の人には、自分のゆめだけが見える', ym_test.count('select * from yume_items'), 1::bigint);
:as_solo
select ym_test.eq('ひとりで使う人には、自分のゆめだけが見える', ym_test.count('select * from yume_items'), 1::bigint);
:as_anon
select ym_test.eq('未ログインでは、ゆめは見えない', ym_test.count('select * from yume_items'), 0::bigint);
select ym_test.raises('未ログインでは、見られる範囲の判定の関数を呼べない',
  format($$select yume_can_see_owner(%L)$$, :mom), 'permission denied');

-- =====================================================================
-- 4. ゆめを直す・消す(update / delete)
-- =====================================================================
:as_dad
select ym_test.eq('パパは、ママが作ったゆめを直せる(家族の誰でも)',
  ym_test.count($$update yume_items set title = '家族でハワイ旅行', memo = '50万円くらい', label = 'family', balloon_color = 'sky', emoji = '🏝️' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select ym_test.eq('パパは、ママが作ったゆめを「叶った」にできる',
  ym_test.count($$update yume_items set fulfilled_on = '2026-12-03', fulfilled_note = 'たのしかった' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select ym_test.eq('「叶った」は取り消せる(叶った日と感想を消す)',
  ym_test.count($$update yume_items set fulfilled_on = null, fulfilled_note = null where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select ym_test.eq('いつごろを、年 → きっかけ に変えられる',
  ym_test.count($$update yume_items set when_kind = 'trigger', when_year = null, when_trigger = '子どもが夏休みのとき' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select ym_test.raises('作った人(created_by)は書き換えられない(列の権限)',
  format($$update yume_items set created_by = %L where id = 'bbbbbbbb-0000-0000-0000-000000000001'$$, :dad), 'permission denied');
select ym_test.raises('作った日時(created_at)は書き換えられない(列の権限)',
  $$update yume_items set created_at = now() - interval '1 year' where id = 'bbbbbbbb-0000-0000-0000-000000000001'$$, 'permission denied');
select ym_test.raises('別の家族の子どもへ、年齢の相手を付け替えられない',
  format($$update yume_items set when_child_id = %L where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, :ken), 'yume_when_target_not_accessible');
select ym_test.eq('パパは、ママが作ったゆめを消せる(家族の誰でも)',
  ym_test.count($$delete from yume_items where title = 'いつかオーロラ' returning 1$$), 1::bigint);

:as_outsider
select ym_test.denied('別の家族の人は、家族Aのゆめを直せない', $$update yume_items set title = 'x' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$);
select ym_test.denied('別の家族の人は、家族Aのゆめを消せない', $$delete from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning 1$$);
:as_solo
select ym_test.denied('ひとりで使う人は、家族Aのゆめを消せない', $$delete from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000002' returning 1$$);
:as_anon
select ym_test.denied('未ログインでは、ゆめを直せない', $$update yume_items set title = 'x' returning 1$$);

-- =====================================================================
-- 5. リンク
-- =====================================================================
:as_dad
select ym_test.eq('パパは、ママが作ったゆめにリンクを足せる',
  ym_test.count($$insert into yume_item_links (item_id, url, title) values ('bbbbbbbb-0000-0000-0000-000000000001', 'https://example.com/hawaii', 'ホテル') returning 1$$), 1::bigint);
select ym_test.ok('タイトルの無いリンクも足せる(http も可)',
  $$insert into yume_item_links (item_id, url) values ('bbbbbbbb-0000-0000-0000-000000000001', 'http://example.com/a')$$);
select ym_test.raises('https:// か http:// で始まらない URL は足せない',
  $$insert into yume_item_links (item_id, url) values ('bbbbbbbb-0000-0000-0000-000000000001', 'javascript:alert(1)')$$, 'url_check');
select ym_test.raises('URL は2000文字まで',
  format($$insert into yume_item_links (item_id, url) values ('bbbbbbbb-0000-0000-0000-000000000001', %L)$$, 'https://example.com/' || repeat('a', 1990)), 'url_check');
select ym_test.ok('リンクを5件まで足せる',
  $$insert into yume_item_links (item_id, url) select 'bbbbbbbb-0000-0000-0000-000000000001', 'https://example.com/' || g from generate_series(3, 5) g$$);
select ym_test.raises('リンクの6件目は足せない',
  $$insert into yume_item_links (item_id, url) values ('bbbbbbbb-0000-0000-0000-000000000001', 'https://example.com/6')$$, 'yume_item_link_limit');
select ym_test.raises('リンクは直せない(足す・消すだけ)',
  $$update yume_item_links set url = 'https://example.com/x'$$, 'permission denied');
:as_mom
select ym_test.eq('ママにも、パパが足したリンクが見える', ym_test.count('select * from yume_item_links'), 5::bigint);
select ym_test.eq('ママは、リンクを消せる',
  ym_test.count($$delete from yume_item_links where url = 'http://example.com/a' returning 1$$), 1::bigint);
:as_outsider
select ym_test.eq('別の家族の人には、家族Aのリンクは見えない', ym_test.count('select * from yume_item_links'), 0::bigint);
select ym_test.raises('別の家族の人は、家族Aのゆめにリンクを足せない',
  $$insert into yume_item_links (item_id, url) values ('bbbbbbbb-0000-0000-0000-000000000001', 'https://example.com/x')$$, 'row-level security');
select ym_test.denied('別の家族の人は、家族Aのリンクを消せない', $$delete from yume_item_links returning 1$$);
:as_anon
select ym_test.eq('未ログインでは、リンクは見えない', ym_test.count('select * from yume_item_links'), 0::bigint);

-- =====================================================================
-- 6. 写真(行と Storage)
-- =====================================================================
-- 端末は、写真を先に送ってから行を作る。
:as_mom
select ym_test.ok('ママは、自分のフォルダへ写真を送れる',
  $$insert into storage.objects (bucket_id, name) values
    ('yume-photos', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg'),
    ('yume-photos', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000002.jpg'),
    ('yume-photos', '11111111-1111-1111-1111-111111111111/unused.jpg')$$);
select ym_test.raises('ほかの人のフォルダへは写真を送れない',
  $$insert into storage.objects (bucket_id, name) values ('yume-photos', '22222222-2222-2222-2222-222222222222/x.jpg')$$, 'row-level security');
select ym_test.eq('ママは、写真の行を作れる',
  ym_test.count($$insert into yume_item_photos (id, item_id, image_path, width, height) values
    ('dddddddd-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg', 1600, 1200),
    ('dddddddd-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000002.jpg', 1200, 1600)
    returning 1$$), 2::bigint);
select ym_test.raises('写真の置き場所は「自分の id/ゆめの id/写真の id.jpg」に限る(ほかの人の写真を指せない)',
  $$insert into yume_item_photos (id, item_id, image_path, width, height) values
    ('dddddddd-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000009.jpg', 10, 10)$$,
  'yume_item_photos_path_check');
select ym_test.eq('どの行も使っていない自分の写真は、自分には見える(後始末のため)',
  ym_test.count($$select * from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg'$$), 1::bigint);

:as_dad
select ym_test.eq('パパには、ママが足した写真の行が見える', ym_test.count('select * from yume_item_photos'), 2::bigint);
select ym_test.eq('パパには、ママが足した写真の実体が見える(行が使っているものだけ)', ym_test.count($$select * from storage.objects where bucket_id = 'yume-photos'$$), 2::bigint);
select ym_test.ok('パパは、感想の写真を足せる(合計5枚まで)',
  $$insert into yume_item_photos (id, item_id, image_path, width, height, for_fulfilled)
    select ('dddddddd-0000-0000-0000-00000000000' || g)::uuid, 'bbbbbbbb-0000-0000-0000-000000000001',
      '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-00000000000' || g || '.jpg', 800, 600, true
    from generate_series(3, 5) g$$);
select ym_test.raises('写真の6枚目は足せない',
  $$insert into yume_item_photos (id, item_id, image_path, width, height) values
    ('dddddddd-0000-0000-0000-000000000006', 'bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000006.jpg', 10, 10)$$,
  'yume_item_photo_limit');
select ym_test.raises('写真の行は直せない(足す・消すだけ)', $$update yume_item_photos set width = 1$$, 'permission denied');
select ym_test.eq('パパは、ママが足した写真の実体を消せる(先に実体を消す)',
  ym_test.count($$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg' returning 1$$), 1::bigint);
select ym_test.eq('パパは、ママが足した写真の行を消せる',
  ym_test.count($$delete from yume_item_photos where id = 'dddddddd-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_postgres
select ym_test.eq('写真の行を消すと、写真の実体が消す予定に入る(端末が先に消していても、念のため。#492)',
  (select array_agg(bucket || ':' || path) from storage_cleanup_queue), array['yume-photos:11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg']);
:as_dad
select ym_test.eq('パパには、ママのフォルダの使われていない写真は見えない', ym_test.count($$select * from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg'$$), 0::bigint);
select ym_test.denied('パパは、ママのフォルダの使われていない写真を消せない', $$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$);

:as_mom
select ym_test.eq('ママは、使われていない自分の写真を消せる(保存に失敗したときの後始末)',
  ym_test.count($$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/unused.jpg' returning 1$$), 1::bigint);

:as_outsider
select ym_test.eq('別の家族の人には、家族Aの写真の行は見えない', ym_test.count('select * from yume_item_photos'), 0::bigint);
select ym_test.eq('別の家族の人には、家族Aの写真の実体は見えない', ym_test.count($$select * from storage.objects where bucket_id = 'yume-photos'$$), 0::bigint);
select ym_test.denied('別の家族の人は、家族Aの写真の実体を消せない', $$delete from storage.objects where bucket_id = 'yume-photos' returning 1$$);
select ym_test.denied('別の家族の人は、家族Aの写真の行を消せない', $$delete from yume_item_photos returning 1$$);
select ym_test.raises('別の家族の人は、家族Aのゆめに写真の行を作れない',
  $$insert into yume_item_photos (id, item_id, image_path, width, height) values
    ('dddddddd-0000-0000-0000-000000000008', 'bbbbbbbb-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000008.jpg', 10, 10)$$,
  'row-level security');
:as_anon
select ym_test.eq('未ログインでは、写真の実体は見えない', ym_test.count($$select * from storage.objects where bucket_id = 'yume-photos'$$), 0::bigint);
select ym_test.raises('未ログインでは、写真を送れない',
  $$insert into storage.objects (bucket_id, name) values ('yume-photos', 'x/y.jpg')$$, 'row-level security');

-- =====================================================================
-- 7. コメント(書いた人だけが直す・消せる)
-- =====================================================================
:as_dad
select ym_test.eq('パパは、ママが作ったゆめにコメントを書ける',
  ym_test.count($$insert into yume_comments (id, item_id, body) values ('eeeeeeee-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', '行きたい!') returning 1$$), 1::bigint);
select ym_test.eq('コメントの作者(user_id)は、サーバーが自分にする', (select user_id::text from yume_comments where id = 'eeeeeeee-0000-0000-0000-000000000001'), '22222222-2222-2222-2222-222222222222');
select ym_test.raises('ほかの人の名前では書けない',
  format($$insert into yume_comments (item_id, body, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', 'x', %L)$$, :mom), 'row-level security');
select ym_test.raises('空のコメントは書けない', $$insert into yume_comments (item_id, body) values ('bbbbbbbb-0000-0000-0000-000000000001', '   ')$$, 'body_check');
select ym_test.raises('コメントは200文字まで', format($$insert into yume_comments (item_id, body) values ('bbbbbbbb-0000-0000-0000-000000000001', %L)$$, repeat('あ', 201)), 'body_check');
select ym_test.eq('パパは、自分のコメントを直せる',
  ym_test.count($$update yume_comments set body = '絶対行きたい!' where id = 'eeeeeeee-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
select ym_test.raises('コメントの作者は書き換えられない(列の権限)',
  format($$update yume_comments set user_id = %L$$, :mom), 'permission denied');
select ym_test.raises('コメントを別のゆめへ付け替えられない(列の権限)',
  $$update yume_comments set item_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'permission denied');

:as_mom
select ym_test.eq('ママにも、パパのコメントが見える', ym_test.count('select * from yume_comments'), 1::bigint);
select ym_test.denied('ママは、パパのコメントを直せない(書いた人だけ)', $$update yume_comments set body = 'x' returning 1$$);
select ym_test.denied('ママは、パパのコメントを消せない(書いた人だけ)', $$delete from yume_comments returning 1$$);
select ym_test.ok('ママも、コメントを書ける',
  $$insert into yume_comments (id, item_id, body) values ('eeeeeeee-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001', 'ホテルはここがいいな')$$);

:as_outsider
select ym_test.eq('別の家族の人には、家族Aのコメントは見えない', ym_test.count('select * from yume_comments'), 0::bigint);
select ym_test.raises('別の家族の人は、家族Aのゆめにコメントを書けない',
  $$insert into yume_comments (item_id, body) values ('bbbbbbbb-0000-0000-0000-000000000001', 'x')$$, 'row-level security');
:as_anon
select ym_test.eq('未ログインでは、コメントは見えない', ym_test.count('select * from yume_comments'), 0::bigint);

:as_dad
select ym_test.eq('パパは、自分のコメントを消せる',
  ym_test.count($$delete from yume_comments where id = 'eeeeeeee-0000-0000-0000-000000000001' returning 1$$), 1::bigint);

-- =====================================================================
-- 8. 家族を抜けたとき(ゆめは、残るメンバーのうち最も早く参加した人へ移る)
-- =====================================================================
:as_mom
select ym_test.eq('ママが家族を抜ける', ym_test.count('delete from group_members where user_id = auth.uid() returning 1'), 1::bigint);
:as_postgres
select ym_test.eq('ママが作ったゆめは、残るメンバーのうち最も早く参加したおばあちゃんへ移る',
  (select count(*) from yume_items where created_by = '55555555-5555-5555-5555-555555555555'), 2::bigint);
select ym_test.eq('ママが作ったゆめは、ママの名前で残らない', (select count(*) from yume_items where created_by = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select ym_test.eq('パパが作ったゆめは、パパのまま', (select count(*) from yume_items where created_by = '22222222-2222-2222-2222-222222222222'), 3::bigint);
select ym_test.eq('写真・リンク・コメントは、ゆめに付いたまま',
  (select (select count(*) from yume_item_photos) + (select count(*) from yume_item_links) + (select count(*) from yume_comments)), 9::bigint);
select ym_test.eq('写真の行の「足した人」は変わらない(置き場所の形が崩れない)',
  (select created_by::text from yume_item_photos where id = 'dddddddd-0000-0000-0000-000000000002'), '11111111-1111-1111-1111-111111111111');

:as_dad
select ym_test.eq('パパには、ママが作ったゆめが引き続き見える', ym_test.count('select * from yume_items'), 5::bigint);
select ym_test.eq('パパには、ママが足した写真も引き続き見える', ym_test.count($$select * from storage.objects where bucket_id = 'yume-photos'$$), 1::bigint);
select ym_test.eq('パパには、抜けたママのコメントも見える', ym_test.count('select * from yume_comments'), 1::bigint);
select ym_test.eq('パパからは、抜けたママの呼び名は見えなくなる', ym_test.count($$select * from yume_user_settings where user_id = '11111111-1111-1111-1111-111111111111'$$), 0::bigint);

:as_mom
select ym_test.eq('抜けたママには、家族Aのゆめは見えなくなる', ym_test.count('select * from yume_items'), 0::bigint);
select ym_test.eq('抜けたママには、家族Aのコメント(自分が書いたものも)見えなくなる', ym_test.count('select * from yume_comments'), 0::bigint);
select ym_test.denied('抜けたママは、自分のフォルダにある写真でも、家族Aのゆめが使っていれば消せない',
  $$delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000002.jpg' returning 1$$);
select ym_test.denied('抜けたママは、自分が書いたコメントでも、見えないゆめのものは消せない', $$delete from yume_comments returning 1$$);
select ym_test.eq('抜けたママは、ひとりでゆめを足せる',
  ym_test.count($$insert into yume_items (id, title) values ('bbbbbbbb-0000-0000-0000-000000000008', 'ひとりでカフェめぐり') returning 1$$), 1::bigint);

:as_outsider
select ym_test.eq('ひとりだけの家族の人が抜ける', ym_test.count('delete from group_members where user_id = auth.uid() returning 1'), 1::bigint);
select ym_test.eq('残る人がいなければ、ゆめは本人に残る', ym_test.count('select * from yume_items'), 1::bigint);

-- =====================================================================
-- 9. 年齢の相手が削除されたとき(「未定」に戻し、メモに元の時期を残す)
-- =====================================================================
-- はなは、ママが抜けたときにおばあちゃんへ移っている(あさノートの transfer_children_on_group_leave)。
:as_gma
select ym_test.eq('おばあちゃんが、子ども「はな」を削除する(共通表 children の操作)',
  ym_test.count($$delete from children where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1$$), 1::bigint);
:as_postgres
select ym_test.eq('はなが10歳のときのゆめは「未定」に戻り、メモに元の時期が残る',
  (select when_kind || '|' || coalesce(when_age::text, 'null') || '|' || coalesce(when_child_id::text, 'null') || '|' || memo
     from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000002'),
  'undecided|null|null|(もとは子どもが10歳のとき)');

:as_gma
select ym_test.eq('おばあちゃんが家族を抜ける(作ったゆめはパパへ移る)', ym_test.count('delete from group_members where user_id = auth.uid() returning 1'), 1::bigint);
:as_postgres
select ym_test.eq('おばあちゃんが持っていたゆめは、パパへ移る', (select count(*) from yume_items where created_by = '22222222-2222-2222-2222-222222222222'), 5::bigint);
update yume_items set memo = repeat('あ', 2000) where id = 'bbbbbbbb-0000-0000-0000-000000000006';
delete from auth.users where id = :gma;
select ym_test.eq('年齢の相手の利用者が退会すると、ゆめは「未定」に戻り、メモの末尾を詰めて元の時期が残る',
  (select when_kind || '|' || char_length(memo) || '|' || right(memo, 15) from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000006'),
  'undecided|2000|' || E'\n' || '(もとは家族が88歳のとき)');

-- =====================================================================
-- 10. 退会(アカウントの削除。service role のため auth.uid() が無い)
-- =====================================================================
delete from auth.users where id = :solo;
select ym_test.eq('ひとりで使っていた人が退会すると、ゆめも消える',
  (select count(*) from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000003'), 0::bigint);
delete from auth.users where id = :mom;
select ym_test.eq('家族を抜けた後に退会しても、家族に移したゆめは残る',
  (select count(*) from yume_items where id = 'bbbbbbbb-0000-0000-0000-000000000001'), 1::bigint);
select ym_test.eq('退会した人のコメントは残り、作者は空になる(画面で「元メンバー」と出す)',
  (select user_id is null from yume_comments where id = 'eeeeeeee-0000-0000-0000-000000000002'), true);
select ym_test.eq('退会した人が足した写真は残り、足した人は空になる',
  (select created_by is null from yume_item_photos where id = 'dddddddd-0000-0000-0000-000000000002'), true);
select ym_test.eq('退会した人の設定は消える', (select count(*) from yume_user_settings where user_id = '11111111-1111-1111-1111-111111111111'), 0::bigint);
select ym_test.eq('家族に残った写真は、消す予定に入らない(#492)',
  (select array_agg(bucket || ':' || path) from storage_cleanup_queue), array['yume-photos:11111111-1111-1111-1111-111111111111/bbbbbbbb-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000001.jpg']);
:as_dad
select ym_test.denied('利用者は、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');
select ym_test.raises('利用者は、消す予定の表に書けない(#492)', $$insert into storage_cleanup_queue (bucket, path) values ('yume-photos', 'x.jpg')$$, 'permission denied');
:as_anon
select ym_test.denied('未ログインは、消す予定の表を読めない(#492)', 'select * from storage_cleanup_queue');

\o
\echo 'yume RLS tests: all passed'
rollback;
