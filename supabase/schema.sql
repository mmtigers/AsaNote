-- あさノート: records + グループ共有 schema

create extension if not exists "uuid-ossp";

create table if not exists records (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  struggled boolean,
  outcome text,
  wake_time time,
  wake_tags text[] not null default '{}',
  trigger_tags text[] not null default '{}',
  reason_tags text[] not null default '{}',
  response_tags text[] not null default '{}',
  depart_time time,
  companion text,
  handoff text,
  memo text check (memo is null or char_length(memo) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 既存環境向け: create table if not existsは新規列を追加しないため、
-- 登校を渋ったか(struggled)を後から入れられるようにここで個別に追加する。
-- outcome(スムーズ/行き渋り/お休みの3値)導入後は使われないが、過去データを
-- 保持するため列自体は残す(破壊的なdropは行わない)。
alter table records add column if not exists struggled boolean;

-- 登校の結果。'smooth' | 'reluctant' | 'absent'。
alter table records add column if not exists outcome text;

-- 記録した人自身のその朝の体調(1〜5、5段階)。PMS周期との相関などを見るための
-- 簡易入力で、任意項目(#3-4)。
alter table records add column if not exists condition_scale smallint
  check (condition_scale is null or condition_scale between 1 and 5);

create index if not exists idx_records_user_id on records(user_id);
create index if not exists idx_records_record_date on records(record_date desc);

-- 場所・訪問記録アプリ(Matane)と同型のグループ共有機構。夫婦・家族単位で記録を
-- 共有する単位。1ユーザーは同時に1グループのみ所属可能(group_members.user_idの
-- unique制約で担保。将来3人以上の家族拡張を見越しN人グループとして設計)。
create table if not exists groups (
  id uuid primary key default uuid_generate_v4(),
  name text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade unique,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- 招待コードは発行から24時間で失効・1回限り使用(used_atが入っていたら再利用不可)。
create table if not exists group_invites (
  id uuid primary key default uuid_generate_v4(),
  group_id uuid not null references groups(id) on delete cascade,
  code text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_group_members_group_id on group_members(group_id);
create index if not exists idx_group_invites_group_id on group_invites(group_id);

-- 作成者・使用者の外部キーは、アカウント(auth.users の行)を消したら null にする(#289)。
-- 当初は削除時の動作が無く(no action)、グループを作った人・招待コードを発行/使用した人の
-- アカウントを消そうとすると外部キー違反で削除そのものが失敗していた(退会機能 #290 の前提)。
-- 3列とも null を許す。グループ・招待コードの行は残り、メンバーやコードの有効性には影響しない
-- (グループの所属は group_members、空のグループの掃除は cleanup_empty_groups_and_invites() が見る)。
-- create table if not exists では既存の表の制約は変わらないため、ここで付け替える。
-- 毎回の適用で付け替え(表のロックと再検証)をしないよう、まだ set null でないときだけ行う。
do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('groups', 'created_by', 'groups_created_by_fkey'),
      ('group_invites', 'created_by', 'group_invites_created_by_fkey'),
      ('group_invites', 'used_by', 'group_invites_used_by_fkey')
    ) as t(tbl, col, con)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', v.tbl)::regclass
        and conname = v.con
        and confdeltype = 'n'
    ) then
      execute format('alter table public.%I drop constraint if exists %I', v.tbl, v.con);
      execute format(
        'alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete set null',
        v.tbl, v.con, v.col
      );
    end if;
  end loop;
end
$$;

alter table records enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table group_invites enable row level security;

-- groups: 自グループのメンバーのみ参照可。created_by = 自分も常に参照可としているのは、
-- 作成直後(まだgroup_membersに自分を追加する前)のinsert...select()で作成した行を
-- 読み返せるようにするため(RLSはINSERT ... RETURNINGにもSELECTポリシーを適用するため)。
drop policy if exists "groups are readable by members" on groups;

create policy "groups are readable by members"
  on groups for select
  to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1 from group_members gm
      where gm.group_id = groups.id and gm.user_id = auth.uid()
    )
  );

drop policy if exists "groups are insertable by their creator" on groups;

create policy "groups are insertable by their creator"
  on groups for insert
  to authenticated
  with check (created_by = auth.uid());

-- group_members: 自分の所属グループのメンバー一覧を閲覧可能。「同じグループの他
-- メンバーかどうか」の判定にgroup_members自身へのサブクエリを使うと無限再帰になるため、
-- SECURITY DEFINER関数経由の判定に置き換える。
create or replace function is_fellow_group_member(p_group_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from group_members
    where group_id = p_group_id and user_id = auth.uid()
  );
$$;

grant execute on function is_fellow_group_member(uuid) to authenticated;

drop policy if exists "group_members are readable by fellow members" on group_members;

create policy "group_members are readable by fellow members"
  on group_members for select
  to authenticated
  using (
    user_id = auth.uid()
    or is_fellow_group_member(group_members.group_id)
  );

-- group_members への参加は、create_group() と redeem_group_invite()(どちらも SECURITY DEFINER で
-- RLS を通らない)だけで行う。クライアントからの直接INSERTは許可しない(INSERTポリシーを作らない)。
-- 以前は「自分が作成したグループに自分自身を追加する」直接INSERTを許可していたため、作成者が一度
-- 脱退しても、招待コードなしで自分のグループへ戻れた(groups の SELECT は created_by = 自分も許す)。
drop policy if exists "group_members are insertable by the founding creator" on group_members;

drop policy if exists "group_members are deletable by themselves" on group_members;

create policy "group_members are deletable by themselves"
  on group_members for delete
  to authenticated
  using (user_id = auth.uid());

-- グループ作成(groups行の追加 + 作成者自身をgroup_membersに追加)を1つのトランザクションで
-- 行うSECURITY DEFINER関数。クライアント側で2回に分けてinsertすると、片方だけ成功した
-- 場合に孤立行が残る詰み状態になるため、アトミックにまとめる。
create or replace function create_group()
returns groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group groups%rowtype;
begin
  if exists (select 1 from group_members where user_id = auth.uid()) then
    raise exception 'already_in_group';
  end if;

  insert into groups (created_by) values (auth.uid())
  returning * into v_group;

  insert into group_members (group_id, user_id) values (v_group.id, auth.uid());

  return v_group;
end;
$$;

grant execute on function create_group() to authenticated;

drop policy if exists "group_invites are readable by group members" on group_invites;

create policy "group_invites are readable by group members"
  on group_invites for select
  to authenticated
  using (
    exists (
      select 1 from group_members gm
      where gm.group_id = group_invites.group_id and gm.user_id = auth.uid()
    )
  );

drop policy if exists "group_invites are insertable by group members" on group_invites;

create policy "group_invites are insertable by group members"
  on group_invites for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and expires_at <= now() + interval '24 hours' + interval '5 minutes'
    and exists (
      select 1 from group_members gm
      where gm.group_id = group_invites.group_id and gm.user_id = auth.uid()
    )
  );

-- 招待コードの総当たり対策(#291): 合わないコードを入れた回数を利用者ごとに数え、15分のあいだに5回
-- 失敗したら、そこから15分は redeem_group_invite() が invite_locked を返す。成功すると数え直す。
-- 回数は SECURITY DEFINER 関数だけが読み書きする(RLS を有効にして、ポリシーは作らない)。
create table if not exists invite_redeem_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_count integer not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz
);

alter table invite_redeem_attempts enable row level security;

-- 招待コードの照合・消費(group_membersへの参加行追加 + group_invites.used_at更新)を
-- 1つのトランザクションで行うSECURITY DEFINER関数。コードが合わないとき(無効・期限切れ・使用済み)は、例外ではなく null を返す。
-- 例外にすると、同じトランザクションで書いた失敗の記録も巻き戻って、回数を数えられないため。
-- ロック中は invite_locked、すでに所属していれば already_in_group(どちらも書き込みをしない例外)。
create or replace function redeem_group_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite group_invites%rowtype;
  v_attempt invite_redeem_attempts%rowtype;
  v_count integer;
  v_window_start timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- 同じ利用者の同時の呼び出しを、この行のロックで1つずつにする(並べて試して回数を逃れるのを防ぐ)。
  insert into invite_redeem_attempts (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select * into v_attempt from invite_redeem_attempts where user_id = auth.uid() for update;

  if v_attempt.locked_until is not null and v_attempt.locked_until > now() then
    raise exception 'invite_locked';
  end if;

  select * into v_invite
  from group_invites
  where code = p_code
    and used_at is null
    and expires_at > now()
  for update;

  if not found then
    if v_attempt.window_started_at < now() - interval '15 minutes' then
      v_count := 1;
      v_window_start := now();
    else
      v_count := v_attempt.failed_count + 1;
      v_window_start := v_attempt.window_started_at;
    end if;

    update invite_redeem_attempts
    set failed_count = v_count,
        window_started_at = v_window_start,
        locked_until = case when v_count >= 5 then now() + interval '15 minutes' else null end
    where user_id = auth.uid();

    return null;
  end if;

  if exists (select 1 from group_members where user_id = auth.uid()) then
    raise exception 'already_in_group';
  end if;

  insert into group_members (group_id, user_id) values (v_invite.group_id, auth.uid());

  update group_invites
  set used_at = now(), used_by = auth.uid()
  where id = v_invite.id;

  update invite_redeem_attempts
  set failed_count = 0, window_started_at = now(), locked_until = null
  where user_id = auth.uid();

  return v_invite.group_id;
end;
$$;

grant execute on function redeem_group_invite(text) to authenticated;

-- グループメンバー一覧画面用。auth.usersのemailはクライアントから直接参照できないため、
-- 自分の所属グループのメンバーに限定してemailを返すSECURITY DEFINER関数を用意する。
create or replace function get_group_members()
returns table (user_id uuid, email text, joined_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select gm.user_id, u.email::text, gm.joined_at
  from group_members gm
  join auth.users u on u.id = gm.user_id
  where gm.group_id = (
    select group_id from group_members where user_id = auth.uid()
  )
  order by gm.joined_at asc;
$$;

grant execute on function get_group_members() to authenticated;

-- 上の4つの関数(同じグループかの判定・グループの作成・招待コードでの参加・メンバー一覧)を使うのは、
-- ログインした利用者だけ(画面の rpc と、group_members のポリシー(to authenticated)の中)。
-- Postgres は新しい関数の実行権を public(全ロール)に、Supabase はさらに anon にも自動で付けるため、
-- authenticated だけに絞る(#496)。関数の中でも本人を確かめているが、それだけに頼らない。
-- ロールが無い環境(CI の素のPostgres)でも失敗しないよう、存在するロールだけを対象にする。
revoke all on function is_fellow_group_member(uuid) from public;
revoke all on function create_group() from public;
revoke all on function redeem_group_invite(text) from public;
revoke all on function get_group_members() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function is_fellow_group_member(uuid) from anon;
    revoke all on function create_group() from anon;
    revoke all on function redeem_group_invite(text) from anon;
    revoke all on function get_group_members() from anon;
  end if;
end
$$;

-- 家族に見せる呼び名(例: ママ、パパ。#545)。あさ・よる・かざる・かでんで共通の値。
-- 既読・コメント・記録の印・設定のメンバー一覧で、メールアドレスの代わりに出す(無い人だけメールを出す)。
-- ゆめ・ごはん・いえ・お酒・えいが・たびは、それぞれの <app>_user_settings.display_name を使い続ける(この表とは同期しない)。
-- 退会(auth.users の削除)で一緒に消える。
create table if not exists user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table user_profiles enable row level security;

drop policy if exists "user_profiles are readable by self or fellow group members" on user_profiles;
drop policy if exists "user_profiles are insertable by self" on user_profiles;
drop policy if exists "user_profiles are updatable by self" on user_profiles;
drop policy if exists "user_profiles are deletable by self" on user_profiles;

-- 読めるのは本人と、同じ家族のメンバーだけ。group_members の行は、同じグループのものしか見えない(上のポリシー)。
create policy "user_profiles are readable by self or fellow group members"
  on user_profiles for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from group_members gm
      where gm.user_id = user_profiles.user_id
        and is_fellow_group_member(gm.group_id)
    )
  );

create policy "user_profiles are insertable by self"
  on user_profiles for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "user_profiles are updatable by self"
  on user_profiles for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "user_profiles are deletable by self"
  on user_profiles for delete
  to authenticated
  using (user_id = auth.uid());

-- 書き換えられるのは呼び名だけ(user_id・作成日時は変えさせない)。
revoke all on user_profiles from anon;
revoke update on user_profiles from authenticated;
grant select, insert, delete on user_profiles to authenticated;
grant update (display_name) on user_profiles to authenticated;

create or replace function user_profiles_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function user_profiles_touch_updated_at() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function user_profiles_touch_updated_at() from anon, authenticated;
  end if;
end
$$;

drop trigger if exists user_profiles_touch_updated_at on user_profiles;
create trigger user_profiles_touch_updated_at
  before update on user_profiles
  for each row execute function user_profiles_touch_updated_at();

-- 空グループと、期限切れで未使用の招待コードの掃除(Issue #128)。
-- 最後のメンバーが脱退しても groups 行と有効期限内の招待コードが残るため、定期的に消す。
--
-- 消してよい根拠(外部キーを全て確認済み):
--   groups(id) を参照する外部キーは group_members.group_id と group_invites.group_id の
--   2つだけで、どちらも on delete cascade。records / children / notification_settings /
--   push_subscriptions などには group_id 列が無く、グループ削除で記録・子ども・通知設定が
--   消えたり孤立したりすることはない(children は created_by、records は user_id で所有される)。
--   空グループ(group_members が0行)を消して連鎖して消えるのは、そのグループの group_invites だけ。
--
-- 使用済みの招待コード(used_at あり)の履歴は、グループが残る限り消さない。
-- 実行できるのは service_role / pg_cron(postgres)のみ。匿名・一般ユーザーには公開しない。
create or replace function cleanup_empty_groups_and_invites()
returns table (deleted_invites integer, deleted_groups integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invites integer;
  v_groups integer;
begin
  -- 先に期限切れ・未使用の招待コードを消す(使用済みは残す)。
  delete from group_invites
  where used_at is null
    and expires_at < now();
  get diagnostics v_invites = row_count;

  -- メンバーが1人もいないグループだけを消す。メンバーがいるグループには触れない。
  -- create_group() は groups と group_members を同一トランザクションで追加するため、
  -- 作成直後の途中状態(メンバー0人)を、ここから見ることはない。
  delete from groups g
  where not exists (
    select 1 from group_members gm where gm.group_id = g.id
  );
  get diagnostics v_groups = row_count;

  return query select v_invites, v_groups;
end;
$$;

-- Supabase は新しい関数に anon / authenticated / service_role への実行権を自動で付けるため、
-- public からの revoke だけでは足りず、明示的に外す。ロールが無い環境(CI の素のPostgres)でも
-- 失敗しないよう、存在するロールだけを対象にする。
revoke all on function cleanup_empty_groups_and_invites() from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on function cleanup_empty_groups_and_invites() from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function cleanup_empty_groups_and_invites() to service_role;
  end if;
end
$$;

-- 複数の子どもがいる家庭向け。groups同様「作成者 + 同じグループのメンバー」が
-- 閲覧できる共有リストとして扱う(id はrecords.child_idから参照する)。
create table if not exists children (
  id uuid primary key default uuid_generate_v4(),
  created_by uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  created_at timestamptz not null default now(),
  -- 誕生日(任意)。既存の DB には下の alter table で足す(create table if not exists は既存の表を変えないため)。
  birth_date date,
  -- ニックネーム・顔写真の置き場所(任意)。同じく下の alter table で足す。
  nickname text check (nickname is null or char_length(nickname) between 1 and 30),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 200)
);

create index if not exists idx_children_created_by on children(created_by);

-- 誕生日(任意)。かざるノートが、作品の制作時の年齢と学年(部屋)を求めるのに使う
-- (apps/sakuhin/docs/SPEC.md §4・§11 D8)。null 可なので、あさノート・よるノートの既存の行・画面には影響しない。
-- 未来の日付かどうかの検査は画面で行う(DB の current_date は UTC のため、日本時間の深夜0〜9時に「今日」を拒んでしまう)。
alter table children add column if not exists birth_date date;

-- ニックネーム(呼び名。任意)と顔写真(任意)。4つのアプリ共通のプロフィール。
-- avatar_path は Storage のバケット child-avatars の中のパス(下)。null 可なので、既存の行・画面には影響しない。
alter table children add column if not exists nickname text check (nickname is null or char_length(nickname) between 1 and 30);
alter table children add column if not exists avatar_path text check (avatar_path is null or char_length(avatar_path) <= 200);

-- 子どもの作成者がグループを脱退したとき、その子どもの所有(created_by)を、同じグループに
-- 残る別のメンバーへ移す(Issue #128)。移さないと、children の SELECT が「作成者 または 作成者と
-- 同じグループのメンバー」のため、残ったメンバーから子どもが見えなくなり、編集・削除もできなくなる。
--
-- 移す先: そのグループで最も早く参加したメンバー(joined_at が最も古い人。同時刻は user_id 順)。
-- 脱退する本人は除く。
-- 何もしない場合: 残るメンバーがいない(最後の1人の脱退)/ 脱退する人が子どもを作っていない。
--   グループに属さない人の子どもには、この関数は触れない(group_members の行の削除が起点のため)。
-- 脱退の経路(クライアントの直接 delete / アカウント削除による連鎖 / SQL)を問わず動くよう、
-- group_members の before delete トリガーにしている(クライアントの変更は不要)。
-- 同じグループの複数人が同時に脱退しても、互いに「脱退する人」へ移し合わないよう、groups の行を
-- ロックして順番に処理する(for no key update は招待・参加の外部キー確認とは衝突しない)。
-- 関連する外部キー: children.created_by は auth.users(id) への on delete cascade(not null)。
-- records.child_id は on delete set null。この関数は created_by を更新するだけで、children の行は
-- 消さないため、records.child_id には影響しない。
create or replace function transfer_children_on_group_leave()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_owner uuid;
begin
  perform 1 from groups where id = old.group_id for no key update;

  select gm.user_id into v_new_owner
  from group_members gm
  where gm.group_id = old.group_id
    and gm.user_id <> old.user_id
  order by gm.joined_at asc, gm.user_id asc
  limit 1;

  if v_new_owner is null then
    return old;
  end if;

  update children
  set created_by = v_new_owner
  where created_by = old.user_id;

  return old;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない。
-- ロールが無い環境(CI の素のPostgres)でも失敗しないよう、存在するロールだけを対象にする。
revoke all on function transfer_children_on_group_leave() from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on function transfer_children_on_group_leave() from %I', v_role);
    end if;
  end loop;
end
$$;

drop trigger if exists trg_transfer_children_on_group_leave on group_members;

create trigger trg_transfer_children_on_group_leave
  before delete on group_members
  for each row
  execute function transfer_children_on_group_leave();

-- 子どもが1人だけ(childrenが0〜1件)の家庭では入力を増やさないため、
-- 記録フォーム側からは常にnullのまま保存する。子どもを削除した場合も記録自体は
-- 残したいため、on delete set nullで「未分類」に戻す(記録を巻き込んで消さない)。
alter table records add column if not exists child_id uuid references children(id) on delete set null;

alter table children enable row level security;

drop policy if exists "children are readable by creator or group members" on children;

create policy "children are readable by creator or group members"
  on children for select
  to authenticated
  using (
    auth.uid() = created_by
    or exists (
      select 1
      from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid()
        and gm_owner.user_id = children.created_by
    )
  );

drop policy if exists "children are insertable by creator" on children;

create policy "children are insertable by creator"
  on children for insert
  to authenticated
  with check (created_by = auth.uid());

drop policy if exists "children are updatable by creator" on children;
drop policy if exists "children are updatable by creator or group members" on children;

-- 更新は、登録した人に加えて、同じグループのメンバーもできる(読み取りと同じ条件。
-- apps/sakuhin/docs/SPEC.md §11 D10)。家族の誰でも名前・誕生日を直せるようにするため。削除は登録した人だけのまま。
-- with check も同じ条件にして、自分が読めない子どもへ書き換えられないようにする。
create policy "children are updatable by creator or group members"
  on children for update
  to authenticated
  using (
    auth.uid() = created_by
    or exists (
      select 1
      from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid()
        and gm_owner.user_id = children.created_by
    )
  )
  with check (
    auth.uid() = created_by
    or exists (
      select 1
      from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid()
        and gm_owner.user_id = children.created_by
    )
  );

-- 画面から更新できる列は、名前と誕生日だけにする(列ごとの権限)。家族のメンバーが created_by を自分に
-- 書き換えて削除の権限を移す、といった操作を DB で止める。所有の移し替え(transfer_children_on_group_leave)は
-- security definer の関数で行うため、この制限を受けない。
revoke update on children from anon, authenticated;
grant update (name, birth_date, nickname, avatar_path) on children to authenticated;

drop policy if exists "children are deletable by creator" on children;

create policy "children are deletable by creator"
  on children for delete
  to authenticated
  using (created_by = auth.uid());

-- 子どもの顔写真(Storage。非公開のバケット)。置き場所は `<アップロードした人の id>/<子どもの id>-<ランダム>.jpg`。
-- 見られるのは、見られる子ども(children の RLS)が使っている写真と、自分のフォルダの写真(差し替え・後始末のため)。
-- 送れるのは自分のフォルダへだけ。消せるのは、見られる子どもが使っている写真と、自分のフォルダの写真。
insert into storage.buckets (id, name, public)
values ('child-avatars', 'child-avatars', false)
on conflict (id) do nothing;

drop policy if exists "child avatars are readable by those who can see the child" on storage.objects;
drop policy if exists "child avatars are uploadable into own folder" on storage.objects;
drop policy if exists "child avatars are deletable by those who can see the child or own" on storage.objects;

create policy "child avatars are readable by those who can see the child"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'child-avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from children c where c.avatar_path = storage.objects.name)
    )
  );

create policy "child avatars are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'child-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "child avatars are deletable by those who can see the child or own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'child-avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from children c where c.avatar_path = storage.objects.name)
    )
  );

-- ---------------------------------------------------------------------
-- Storage の写真の後片づけ(#492)
-- ---------------------------------------------------------------------
-- 写真の行(子どもの顔写真・各アプリの記録の写真)が消えたとき、Storage のファイルは消えない。端末からは自分のフォルダの
-- ファイルしか消せない(家族が付けた写真・家族が登録した顔写真は消せない)うえ、親の行の削除による連鎖では、端末は
-- どの写真が消えたかを知らない。そのため、行が消えたら(直接の削除でも、連鎖でも、パスの差し替えでも)、DB のトリガーが
-- 「消す予定」の表へ、バケットとパスを書く。権限のある Edge Function(cleanup-storage。service role)が定期実行(cron)で
-- この表を少しずつ読み、パスを使う行がもう無いことを確かめてから Storage API で消し、消せた行をこの表から消す
-- (docs/storage-cleanup.md)。Storage のファイルは SQL では消せない(Supabase は storage.objects の直接の削除を拒む)。
--
-- 共通表にしたのは、全アプリの写真を1つの関数で片づけるため。アプリの schema.sql は、自分の表に
-- 「after update of <パスの列> or delete」のトリガー(関数は下の storage_cleanup_enqueue)を置くだけ(安全検査は、
-- 自分の表へのトリガーとして通す)。新しいバケットを足したら、トリガーと Edge Function の参照の一覧
-- (supabase/functions/_shared/storageCleanupHandler.ts の STORAGE_REFERENCES)にも足す(docs/NEW_APP.md「4. DB」)。
--
-- サーバー専用: RLS を有効にしてポリシーを置かない。anon / authenticated の表の権限も外す(読めない・書けない)。
-- 同じバケット・パスは1行だけ(もう一度消されたら、登録の時刻を新しくする。後から同じパスの行が作られて、また消えた場合)。
create table if not exists storage_cleanup_queue (
  id uuid primary key default uuid_generate_v4(),
  bucket text not null,
  path text not null,
  -- 消す予定に入れた時刻。Edge Function は、ここから一定の時間(1時間)が過ぎたものだけを消す(ほかの端末が、消えた記録の
  -- 写真をまだ表示している間に消さないように。署名付き URL の期限と同じ長さ)。
  created_at timestamptz not null default now(),
  -- 消すのに失敗した回数。失敗が続くものは後回しにし、上限を超えたら自動では試さない(docs/storage-cleanup.md)。
  attempts integer not null default 0,
  constraint storage_cleanup_queue_bucket_path_key unique (bucket, path)
);

create index if not exists idx_storage_cleanup_queue_due on storage_cleanup_queue(attempts, created_at);

alter table storage_cleanup_queue enable row level security;

-- トリガー関数(アプリの schema.sql からも使う)。引数: 1つめがバケット、2つめ以降がパスの列の名前。
-- 削除では、消えた行の各列のパスを、更新では、値が変わった列の古いパスを登録する(null・空は登録しない)。
-- 呼んだ利用者は消す予定の表に書けないので security definer。行の削除そのものは止めない(登録は1行の upsert だけ)。
create or replace function storage_cleanup_enqueue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bucket text := tg_argv[0];
  v_old jsonb := to_jsonb(old);
  v_new jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  v_path text;
  i integer;
begin
  for i in 1 .. tg_nargs - 1 loop
    v_path := v_old ->> tg_argv[i];
    if v_path is not null and v_path <> ''
       and (tg_op = 'DELETE' or v_path is distinct from (v_new ->> tg_argv[i])) then
      insert into storage_cleanup_queue (bucket, path)
      values (v_bucket, v_path)
      on conflict (bucket, path) do update set created_at = now(), attempts = 0;
    end if;
  end loop;
  return null;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない(#496)。
revoke all on function storage_cleanup_enqueue() from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on function storage_cleanup_enqueue() from %I', v_role);
      execute format('revoke all on table storage_cleanup_queue from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on table storage_cleanup_queue to service_role;
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- ノート間のログインの引き継ぎ(#489。docs/session-handoff-design.md の (A))
-- ---------------------------------------------------------------------
-- 「ほかのノート」を開くとき、URL に token を載せて同じセッションを分け合うと、片方の更新でもう片方がログアウトされる
-- (refresh token の再利用の検出)。そこで、開く側が Edge Function(session-handoff)に1回だけ使えるコードを作ってもらい、
-- URL にはそのコードだけを載せる。開いた先はコードを Edge Function で交換し、自分の新しいセッションを作る。
-- この表には、コードそのものではなく SHA-256 のハッシュだけを置く(表を読まれても、コードは分からない)。
--
-- サーバー専用: RLS を有効にしてポリシーを置かない。anon / authenticated の表の権限も外す(読めない・書けない)。
-- 期限(数分)を過ぎた行・使った行は、Edge Function が作るときに消す。退会するとアカウントの削除の連鎖で消える。
create table if not exists session_handoff_codes (
  -- コードの SHA-256(16進)。コードそのものは保存しない。
  code_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- この時刻を過ぎたら交換できない。
  expires_at timestamptz not null,
  -- 交換した時刻。1回だけ使える(交換するときに、null の行だけを更新する)。
  used_at timestamptz
);

create index if not exists idx_session_handoff_codes_user on session_handoff_codes(user_id, created_at);
create index if not exists idx_session_handoff_codes_expires on session_handoff_codes(expires_at);

alter table session_handoff_codes enable row level security;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on table session_handoff_codes from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on table session_handoff_codes to service_role;
  end if;
end
$$;

-- 子どもの顔写真(child-avatars)。家族が顔写真を差し替えたとき・子どもを消したとき、ほかの人のフォルダの写真は端末から消せない。
drop trigger if exists children_storage_cleanup on children;
create trigger children_storage_cleanup
  after update of avatar_path or delete on children
  for each row execute function storage_cleanup_enqueue('child-avatars', 'avatar_path');

-- records: 本人 + 同じグループのメンバーの記録を閲覧可能。編集・削除は本人のみ
-- (パートナーの記録はタイムラインで「表示のみ」になる)。
drop policy if exists "records are readable by owner or group members" on records;
drop policy if exists "records are insertable by owner" on records;
drop policy if exists "records are updatable by owner" on records;
drop policy if exists "records are deletable by owner" on records;

create policy "records are readable by owner or group members"
  on records for select
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid()
        and gm_owner.user_id = records.user_id
    )
  );

create policy "records are insertable by owner"
  on records for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "records are updatable by owner"
  on records for update
  to authenticated
  using (auth.uid() = user_id);

create policy "records are deletable by owner"
  on records for delete
  to authenticated
  using (auth.uid() = user_id);

-- records.child_id には、自分から見える子ども(作成者が自分、または同じグループのメンバーが作成)
-- だけを指定できる。RLS の insert / update の with check では「他人の子どもIDを指定できない」を
-- 表現できても、グループを抜けた後に見えなくなった子どものIDが残る古い記録の再同期(クライアントは
-- upsert する)まで拒否してしまうため、トリガーで「child_id が今回変わる場合だけ」確かめる。
-- SECURITY INVOKER(既定)なので、下の select は children の RLS(見える子どもだけ)に従う。
create or replace function records_check_child_access()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.child_id is null then
    return new;
  end if;

  -- 既存の記録で child_id が変わらない場合(upsert の insert 側を含む)は確かめない。
  if new.child_id is not distinct from (select r.child_id from records r where r.id = new.id) then
    return new;
  end if;

  if not exists (select 1 from children c where c.id = new.child_id) then
    raise exception 'child_not_accessible' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_records_check_child_access on records;

create trigger trg_records_check_child_access
  before insert or update of child_id on records
  for each row
  execute function records_check_child_access();

-- 未入力日のリマインドPush通知(#3-2)。本体の送信は Edge Function
-- (supabase/functions/send-reminders)がservice roleで行うため、以下のRLSは
-- クライアント(記録した本人)が自分の購読・設定を読み書きする用途のみを想定する。

-- Push通知の購読情報。1ユーザーが複数端末を持ちうるため、endpointごとに複数行を許容する
-- (同じendpointでの再購読はupsertで更新)。
create table if not exists push_subscriptions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id on push_subscriptions(user_id);

alter table push_subscriptions enable row level security;

drop policy if exists "push_subscriptions are readable by owner" on push_subscriptions;
drop policy if exists "push_subscriptions are insertable by owner" on push_subscriptions;
drop policy if exists "push_subscriptions are updatable by owner" on push_subscriptions;
drop policy if exists "push_subscriptions are deletable by owner" on push_subscriptions;

create policy "push_subscriptions are readable by owner"
  on push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

create policy "push_subscriptions are insertable by owner"
  on push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "push_subscriptions are updatable by owner"
  on push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id);

create policy "push_subscriptions are deletable by owner"
  on push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 通知設定。ユーザー1人につき1行(reminder_timeの既定値21:00は#3-2の要件どおり)。
create table if not exists notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reminder_time time not null default '21:00',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- パートナーがきろくを新規に記入したときのPush通知(#3-2の拡張)を受け取るか。
-- リマインド(enabled)とは別のON/OFFで、既定はOFF(通知許可を求める操作を伴うため、
-- 本人が明示的にONにするまで送らない)。
alter table notification_settings add column if not exists notify_partner_record boolean not null default false;

alter table notification_settings enable row level security;

drop policy if exists "notification_settings are readable by owner" on notification_settings;
drop policy if exists "notification_settings are insertable by owner" on notification_settings;
drop policy if exists "notification_settings are updatable by owner" on notification_settings;
drop policy if exists "notification_settings are deletable by owner" on notification_settings;

create policy "notification_settings are readable by owner"
  on notification_settings for select
  to authenticated
  using (auth.uid() = user_id);

create policy "notification_settings are insertable by owner"
  on notification_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "notification_settings are updatable by owner"
  on notification_settings for update
  to authenticated
  using (auth.uid() = user_id);

create policy "notification_settings are deletable by owner"
  on notification_settings for delete
  to authenticated
  using (auth.uid() = user_id);

-- パートナーがきろくにコメントしたときのPush通知を受け取るか。notify_partner_recordと同じく既定はOFF。
alter table notification_settings add column if not exists notify_partner_comment boolean not null default false;

-- 連絡メモの下書きができたときのPush通知を受け取るか(apps/yoru/docs/liaison-memo.md §3)。
-- notify_partner_* と違い既定はON。行が無い人にも送る(Edge Function 側で「行が無い=ON」として扱う)。
-- よるノートの evening_notification_settings.notify_liaison_memo と同じ意味。
alter table notification_settings add column if not exists notify_liaison_memo boolean not null default true;

-- 記録の「読んだ」印。誰が(user_id)どの記録(record_id)を読んだかを1行で表し、押した日時を残す。
-- 自分の記録にも押せる(読む側が未読/既読を見分けるため)。記録が見える人(本人+同じグループのメンバー)
-- だけが読み書きでき、行は追加のみ(取り消しなし)。印は記録を保存し直しても消えない。
create table if not exists record_reads (
  record_id uuid not null references records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (record_id, user_id)
);

alter table record_reads enable row level security;

-- 記録へのひとこと。1つの記録につき1人1件まで(主キー)。書いた本人だけが編集・削除できる。
-- 「記録が見える人だけ」の判定は、records自身のRLS(本人+同じグループ)を exists のサブクエリ経由で
-- 効かせる(recordsの閲覧条件を二重に書かない)。
create table if not exists record_comments (
  record_id uuid not null references records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (record_id, user_id)
);

alter table record_comments enable row level security;

drop policy if exists "record_reads are readable by those who can see the record" on record_reads;
drop policy if exists "record_reads are insertable by self" on record_reads;
drop policy if exists "record_comments are readable by those who can see the record" on record_comments;
drop policy if exists "record_comments are insertable by self" on record_comments;
drop policy if exists "record_comments are updatable by author" on record_comments;
drop policy if exists "record_comments are deletable by author" on record_comments;

create policy "record_reads are readable by those who can see the record"
  on record_reads for select
  to authenticated
  using (exists (select 1 from records r where r.id = record_reads.record_id));

create policy "record_reads are insertable by self"
  on record_reads for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (select 1 from records r where r.id = record_reads.record_id)
  );

create policy "record_comments are readable by those who can see the record"
  on record_comments for select
  to authenticated
  using (exists (select 1 from records r where r.id = record_comments.record_id));

create policy "record_comments are insertable by self"
  on record_comments for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (select 1 from records r where r.id = record_comments.record_id)
  );

create policy "record_comments are updatable by author"
  on record_comments for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from records r where r.id = record_comments.record_id)
  );

create policy "record_comments are deletable by author"
  on record_comments for delete
  to authenticated
  using (auth.uid() = user_id);

-- 未入力日のリマインドPushの送信済み記録(#130)。send-reminders は設定時刻を過ぎて直近N分以内の
-- ユーザーを対象にする(cron/関数の1分の欠けを取り戻す)ため、同じ日に二重送信しないよう、
-- 「ユーザー × JSTの日付」ごとに1行を残す。主キーの衝突で、同時実行された関数同士も二重に送らない。
-- Edge Function(service role)だけが読み書きする。RLSを有効にしてポリシーを一切作らず、
-- authenticated / anon からは読めも書けもしない(analytics_eventsの集計ビューと同じ「サーバー専用」の扱い)。
create table if not exists reminder_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_on date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, sent_on)
);

alter table reminder_deliveries enable row level security;

-- Supabase は新しいテーブルに anon / authenticated への権限を自動で付けるため、明示的に外す。
-- ロールが無い環境(CI の素のPostgres)でも失敗しないよう、存在するロールだけを対象にする。
revoke all on table reminder_deliveries from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on table reminder_deliveries from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, delete on table reminder_deliveries to service_role;
  end if;
end
$$;

-- 記録フローの計測イベント(所要時間・離脱率の分析用)。書き込み専用ログとして扱い、
-- クライアントからの読み取りは許可しない(集計はダッシュボード等からservice role/
-- ダッシュボードSQLで行う想定)。ログイン前(オフライン専用利用)は同期先が無いため、
-- クライアント側(src/lib/analytics.ts)はそもそも送信しない。
create table if not exists analytics_events (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id uuid,
  event_name text not null,
  properties jsonb not null default '{}',
  client_ts timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_events_user_id on analytics_events(user_id);
create index if not exists idx_analytics_events_record_id on analytics_events(record_id);

-- properties の大きさの上限(#199)。ログイン済みなら誰でも insert できるため、大きな値で表を膨らませられない
-- ようにする(client_errors.context と同じ 2000 字。クライアントが送るのは数十字の区分名・真偽値・件数のみ)。
-- not valid: 既存の行は検査せず、これから入る行だけ検査する(再適用しても同じ結果になるよう、作り直す)。
alter table analytics_events drop constraint if exists analytics_events_properties_check;
alter table analytics_events add constraint analytics_events_properties_check
  check (char_length(properties::text) <= 2000) not valid;

alter table analytics_events enable row level security;

drop policy if exists "analytics_events are insertable by their own user" on analytics_events;

create policy "analytics_events are insertable by their own user"
  on analytics_events for insert
  to authenticated
  with check (auth.uid() = user_id);

-- ブラウザ側で起きた想定外のエラーの記録(後から原因を追うための書き込み専用ログ)。
-- console.error はユーザーの端末に残るだけで開発者には届かないため、error.tsx / window の
-- error・unhandledrejection で捕まえたものを、パッケージ共通の reportClientError()
-- (packages/core/src/platform/clientErrors.ts)がここへ送る。あさノート・よるノート・かざるノート・ゆめノートで共用する。
-- ログイン前や認証切れでも原因を残したいので anon からの insert も許可する(user_id は null)。
-- analytics_events と同じく読み取りは許可せず、確認はダッシュボードのSQL Editor/service
-- roleから行う。巨大な値で表を膨らませられないよう、長さはcheck制約で縛る。
create table if not exists client_errors (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete set null,
  app text not null,
  source text not null,
  message text not null check (char_length(message) <= 1000),
  stack text check (char_length(stack) <= 8000),
  path text check (char_length(path) <= 500),
  user_agent text check (char_length(user_agent) <= 500),
  app_version text check (char_length(app_version) <= 50),
  client_ts timestamptz not null,
  created_at timestamptz not null default now()
);

-- 連絡メモの下書き(仕様: apps/yoru/docs/liaison-memo.md)。療育先などへ毎週送るメモの下書きを、
-- Edge Function(generate-liaison-memos。service role)が記録から AI で作り、ここへ保存する。
-- いずれあさノートからも参照するため、共通表として置く(よるノートの型はスタブ
-- apps/yoru/supabase/ci/shared-tables-stub.sql 経由。列を変えたらスタブも合わせる)。
-- 読み書きできるのは、子どもが見える人(children の RLS。作成者と同じグループのメンバー)。

-- 設定(子ども1人に1行)。グループで共有する。消さずに enabled=false で止める(削除のポリシーは作らない)。
-- weekday は 0=日〜6=土、hour は日本時間の時(1時間きざみ)。
create table if not exists liaison_memo_settings (
  child_id uuid primary key references children(id) on delete cascade,
  enabled boolean not null default false,
  consented_by uuid references auth.users(id) on delete set null,
  consented_at timestamptz,
  weekday smallint not null default 4 check (weekday between 0 and 6),
  hour smallint not null default 13 check (hour between 0 and 23),
  target_chars smallint not null default 80 check (target_chars between 50 and 300 and target_chars % 10 = 0),
  recipient_label text not null default '療育先' check (char_length(recipient_label) between 1 and 20),
  include_memo boolean not null default true,
  style_examples text[] not null default '{}' check (cardinality(style_examples) <= 3),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (not enabled or consented_at is not null)
);

-- 伏せたい名前(#299): 子どもの呼び名・愛称、友だち・先生など。AI に送る前に「〇〇」に置き換える
-- (子どもの登録名は、ここに無くても置き換える)。各要素の長さは下のトリガーで確かめる。
-- 既存の環境にも反映されるよう、create table とは別に add column if not exists で足す。
alter table liaison_memo_settings
  add column if not exists masked_names text[] not null default '{}' check (cardinality(masked_names) <= 20);

-- 下書き(子ども × 回に1行)。回は予定日(due_date。設定の曜日に当たる日)で識別し、二重に作らない。
-- status: generating(作成中。locked_at が作成中の印)/ generated / no_records(記録が無く AI を呼ばなかった)/ failed。
-- regenerate_count: 作り直し・今すぐ作るの回数。上限3を DB でも守る。
-- contact_*: 「スタッフへの連絡事項」欄の下書き(伝えることがある週だけ。無ければ null)と、その編集後。
-- クライアントが更新できるのは edited_text / contact_edited_text / final_text / sent_at / sent_by だけ(列の権限。下の do ブロック)。
create table if not exists liaison_memos (
  id uuid primary key default uuid_generate_v4(),
  child_id uuid not null references children(id) on delete cascade,
  due_date date not null,
  asa_from date,
  asa_to date,
  yoru_from date,
  yoru_to date,
  status text not null default 'generating' check (status in ('generating', 'generated', 'no_records', 'failed')),
  error text check (error is null or char_length(error) <= 200),
  attempts smallint not null default 0 check (attempts between 0 and 10),
  locked_at timestamptz,
  draft_text text check (draft_text is null or char_length(draft_text) <= 2000),
  edited_text text check (edited_text is null or char_length(edited_text) <= 2000),
  contact_draft_text text check (contact_draft_text is null or char_length(contact_draft_text) <= 500),
  contact_edited_text text check (contact_edited_text is null or char_length(contact_edited_text) <= 500),
  final_text text check (final_text is null or char_length(final_text) <= 2000),
  sent_at timestamptz,
  sent_by uuid references auth.users(id) on delete set null,
  regenerate_count smallint not null default 0 check (regenerate_count between 0 and 3),
  model text check (model is null or char_length(model) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (child_id, due_date),
  check (sent_at is null or final_text is not null)
);

create index if not exists idx_liaison_memos_child_due on liaison_memos(child_id, due_date desc);

-- 設定の作成・変更で、変えた人・日時と、同意した人・日時をサーバー側で入れる(クライアントの値は使わない)。
-- 同意は「オフ→オン」(作成時にオンを含む)のときに、その操作をした人で記録し直す。それ以外は前の値を保つ。
-- 書き方の見本は、各要素を1〜400字に制限する(CHECK では要素ごとに書けないため、ここで確かめる)。伏せたい名前も同様(1〜20字)。
create or replace function liaison_memo_settings_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1 from unnest(new.style_examples) as e(v)
    where e.v is null or char_length(btrim(e.v)) = 0 or char_length(e.v) > 400
  ) then
    raise exception 'style_example_invalid' using errcode = '23514';
  end if;

  -- 伏せたい名前は、各要素を1〜20字(前後の空白を除いて空でない)に制限する(#299)。
  if exists (
    select 1 from unnest(new.masked_names) as n(v)
    where n.v is null or char_length(btrim(n.v)) = 0 or char_length(n.v) > 20
  ) then
    raise exception 'masked_name_invalid' using errcode = '23514';
  end if;

  new.updated_by := auth.uid();
  new.updated_at := now();

  if new.enabled and (tg_op = 'INSERT' or not old.enabled) then
    new.consented_by := auth.uid();
    new.consented_at := now();
  elsif tg_op = 'INSERT' then
    new.consented_by := null;
    new.consented_at := null;
  else
    new.consented_by := old.consented_by;
    new.consented_at := old.consented_at;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_liaison_memo_settings_before_write on liaison_memo_settings;
create trigger trg_liaison_memo_settings_before_write
  before insert or update on liaison_memo_settings
  for each row execute function liaison_memo_settings_before_write();

-- 下書きの更新。クライアント(auth.uid() がある)からの「送った」は、日時と押した人をサーバー側で入れ、
-- 取り消し(sent_at を null)では最終版も消す。service role(auth.uid() が null)の更新には手を出さない。
create or replace function liaison_memos_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();

  if auth.uid() is not null then
    if new.sent_at is null then
      new.sent_by := null;
      new.final_text := null;
    elsif old.sent_at is null then
      new.sent_at := now();
      new.sent_by := auth.uid();
    else
      new.sent_at := old.sent_at;
      new.sent_by := old.sent_by;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_liaison_memos_before_update on liaison_memos;
create trigger trg_liaison_memos_before_update
  before update on liaison_memos
  for each row execute function liaison_memos_before_update();

alter table liaison_memo_settings enable row level security;
alter table liaison_memos enable row level security;

drop policy if exists "liaison_memo_settings readable by child viewers" on liaison_memo_settings;
drop policy if exists "liaison_memo_settings insertable by child viewers" on liaison_memo_settings;
drop policy if exists "liaison_memo_settings updatable by child viewers" on liaison_memo_settings;
drop policy if exists "liaison_memos readable by child viewers" on liaison_memos;
drop policy if exists "liaison_memos updatable by child viewers" on liaison_memos;

-- 「子どもが見える人」は、children 自身の RLS を exists のサブクエリ経由で効かせる(条件を二重に書かない)。
create policy "liaison_memo_settings readable by child viewers"
  on liaison_memo_settings for select
  to authenticated
  using (exists (select 1 from children c where c.id = liaison_memo_settings.child_id));

create policy "liaison_memo_settings insertable by child viewers"
  on liaison_memo_settings for insert
  to authenticated
  with check (exists (select 1 from children c where c.id = liaison_memo_settings.child_id));

create policy "liaison_memo_settings updatable by child viewers"
  on liaison_memo_settings for update
  to authenticated
  using (exists (select 1 from children c where c.id = liaison_memo_settings.child_id))
  with check (exists (select 1 from children c where c.id = liaison_memo_settings.child_id));

create policy "liaison_memos readable by child viewers"
  on liaison_memos for select
  to authenticated
  using (exists (select 1 from children c where c.id = liaison_memos.child_id));

create policy "liaison_memos updatable by child viewers"
  on liaison_memos for update
  to authenticated
  using (exists (select 1 from children c where c.id = liaison_memos.child_id))
  with check (exists (select 1 from children c where c.id = liaison_memos.child_id));

-- 権限。Supabase は新しい表に anon / authenticated への全権限を自動で付けるため、いったん外してから付け直す。
-- RLS は列を区別できないので、liaison_memos の更新は列単位の権限で edited_text / contact_edited_text / final_text / sent_at / sent_by に限る
-- (行の作成・削除と、下書き・状態などの列は Edge Function=service role だけが書く)。
-- ロールが無い環境(CI の素のPostgres)でも失敗しないよう、存在するロールだけを対象にする。
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table liaison_memo_settings from anon;
    revoke all on table liaison_memos from anon;
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table liaison_memo_settings from authenticated;
    revoke all on table liaison_memos from authenticated;
    grant select, insert, update on table liaison_memo_settings to authenticated;
    grant select on table liaison_memos to authenticated;
    grant update (edited_text, contact_edited_text, final_text, sent_at, sent_by) on table liaison_memos to authenticated;
  end if;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on table liaison_memo_settings to service_role;
    grant select, insert, update, delete on table liaison_memos to service_role;
  end if;
end
$$;

-- 試したこと(ルール変更)と検討事項ボード(SPEC「試したこと」)。よるノートの evening_rules / evening_concerns
-- (apps/yoru/supabase/schema.sql)と同じ形で、あさノート用に別の表を持つ(朝と夜で試すことが違うため、混ぜない)。
-- 家族(グループ)で共有する設定情報なので、閲覧・編集・削除は作成者と同じグループのメンバーなら誰でもできる
-- (children と違い、片方の親が立てた項目をもう片方が解決済みにできる必要があるため)。
create table if not exists morning_rules (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  child_id uuid references children(id) on delete set null, -- null = 子ども全員
  title text not null check (char_length(title) between 1 and 100),
  started_on date not null,
  ended_on date,
  created_at timestamptz not null default now()
);

create table if not exists morning_concerns (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  child_id uuid references children(id) on delete set null, -- null = 子ども全員
  title text not null check (char_length(title) between 1 and 200),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

alter table morning_rules enable row level security;
alter table morning_concerns enable row level security;

-- 更新ポリシーは同じグループのメンバーにも開いているため、user_id を書き換えて他の人の
-- 持ち物にしたり自分の持ち物にしたりできてしまう。作成者(user_id)は変更不可にする。
create or replace function morning_prevent_owner_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'owner_change_not_allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists morning_rules_keep_owner on morning_rules;
create trigger morning_rules_keep_owner
  before update on morning_rules
  for each row execute function morning_prevent_owner_change();

drop trigger if exists morning_concerns_keep_owner on morning_concerns;
create trigger morning_concerns_keep_owner
  before update on morning_concerns
  for each row execute function morning_prevent_owner_change();

drop policy if exists "morning_rules are readable by owner or group members" on morning_rules;
drop policy if exists "morning_rules are insertable by owner" on morning_rules;
drop policy if exists "morning_rules are updatable by owner or group members" on morning_rules;
drop policy if exists "morning_rules are deletable by owner or group members" on morning_rules;

create policy "morning_rules are readable by owner or group members"
  on morning_rules for select to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_rules.user_id
    )
  );
create policy "morning_rules are insertable by owner"
  on morning_rules for insert to authenticated with check (auth.uid() = user_id);
create policy "morning_rules are updatable by owner or group members"
  on morning_rules for update to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_rules.user_id
    )
  );
create policy "morning_rules are deletable by owner or group members"
  on morning_rules for delete to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_rules.user_id
    )
  );

drop policy if exists "morning_concerns are readable by owner or group members" on morning_concerns;
drop policy if exists "morning_concerns are insertable by owner" on morning_concerns;
drop policy if exists "morning_concerns are updatable by owner or group members" on morning_concerns;
drop policy if exists "morning_concerns are deletable by owner or group members" on morning_concerns;

create policy "morning_concerns are readable by owner or group members"
  on morning_concerns for select to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_concerns.user_id
    )
  );
create policy "morning_concerns are insertable by owner"
  on morning_concerns for insert to authenticated with check (auth.uid() = user_id);
create policy "morning_concerns are updatable by owner or group members"
  on morning_concerns for update to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_concerns.user_id
    )
  );
create policy "morning_concerns are deletable by owner or group members"
  on morning_concerns for delete to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from group_members gm_self
      join group_members gm_owner on gm_owner.group_id = gm_self.group_id
      where gm_self.user_id = auth.uid() and gm_owner.user_id = morning_concerns.user_id
    )
  );

-- 後から足した列と制約(create table if not exists は既存テーブルを変えないため、ここで冪等に足す)。
-- source: 捕まえたエラーに加え、握りつぶされる同期失敗(sync-failure)・端末DB不可(local-db)・受け止めたエラー(handled-error。場所は context.where。#213)も記録する。
-- context: 調査用の付帯情報(オンライン状態・同期待ち件数など)。記録の内容は入れない。
alter table client_errors add column if not exists context jsonb;
alter table client_errors drop constraint if exists client_errors_context_check;
alter table client_errors add constraint client_errors_context_check
  check (char_length(context::text) <= 2000);
-- app: 送ってくるアプリ。型(packages/core/src/platform/clientErrorApps.ts の CLIENT_ERROR_APPS)と同じ一覧にする(足し忘れると、
-- そのアプリのエラーは insert が丸ごと失敗して1件も届かない。#356。clientErrors.test.ts が一致を検査する)。
-- not valid: 既存の行は検査せず、これから入る行だけ検査する(再適用しても同じ結果になるよう、作り直す)。
alter table client_errors drop constraint if exists client_errors_app_check;
alter table client_errors add constraint client_errors_app_check
  check (app in ('asa', 'yoru', 'sakuhin', 'yume', 'gohan', 'ie', 'kaden', 'osake', 'eiga', 'tabi')) not valid;
alter table client_errors drop constraint if exists client_errors_source_check;
alter table client_errors add constraint client_errors_source_check
  check (source in ('error-boundary', 'window-error', 'unhandled-rejection', 'sync-failure', 'local-db', 'handled-error'));

create index if not exists idx_client_errors_created_at on client_errors(created_at desc);

alter table client_errors enable row level security;

drop policy if exists "client_errors are insertable by anyone for themselves" on client_errors;

create policy "client_errors are insertable by anyone for themselves"
  on client_errors for insert
  to anon, authenticated
  with check (user_id is null or auth.uid() = user_id);

-- 匿名(anon)からの insert は anon キーが公開値のため、第三者が REST で連投できる。1行の大きさは上の
-- check 制約で縛っているが、件数は縛れていなかったため、総行数の上限を設ける(#216)。上限に達すると
-- insert は失敗する(クライアントは fire-and-forget のため、画面には影響しない)。古い行は
-- cleanup_old_logs()(下)が定期的に消すので、通常は上限に達しない。上限=20,000行(1行は最大でも約10KBで、
-- 実際はほぼ1KB前後)。RLS で anon は client_errors を読めないため、件数は security definer で数える。
create or replace function client_errors_enforce_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from client_errors) >= 20000 then
    raise exception 'client_errors is full (cap: 20000 rows)' using errcode = '54000';
  end if;
  return new;
end;
$$;

drop trigger if exists client_errors_enforce_cap on client_errors;
create trigger client_errors_enforce_cap
  before insert on client_errors
  for each row execute function client_errors_enforce_cap();

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない(#496)。
-- トリガーとしての実行には、呼んだ人の実行権は要らない(未ログインの insert でも上限の確認は動く)。
revoke all on function client_errors_enforce_cap() from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on function client_errors_enforce_cap() from %I', v_role);
    end if;
  end loop;
end
$$;

-- 古いログの掃除(#199・#216)。保管期間: client_errors は 90 日、reminder_deliveries は 7 日
-- (send-reminders が使うのは当日の行だけで、残りは調査用)、analytics_events は 365 日(あさノート・
-- よるノートが共有する表。集計は日別なので、年単位で比べられれば足りる)。
-- cleanup_empty_groups_and_invites() と同じ方式で、実行できるのは service_role と pg_cron(postgres)だけ。
-- 定期実行の登録(supabase/cron-cleanup-logs.sql)は手動。
-- 戻り値の列を変えるときは create or replace では変えられないため、先に drop する(権限は下の do ブロックで
-- 付け直す。db-deploy.yml は --single-transaction で適用するので、権限の無い状態は外から見えない)。
drop function if exists cleanup_old_logs();
create function cleanup_old_logs()
returns table (deleted_client_errors integer, deleted_reminder_deliveries integer, deleted_analytics_events integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_errors integer;
  v_deliveries integer;
  v_events integer;
begin
  delete from client_errors
  where created_at < now() - interval '90 days';
  get diagnostics v_errors = row_count;

  delete from reminder_deliveries
  where sent_on < (now() at time zone 'Asia/Tokyo')::date - 7;
  get diagnostics v_deliveries = row_count;

  delete from analytics_events
  where created_at < now() - interval '365 days';
  get diagnostics v_events = row_count;

  return query select v_errors, v_deliveries, v_events;
end;
$$;
revoke all on function cleanup_old_logs() from public;

-- client_errors の確認用ビュー(直近7日を、画面・種類・文言ごとに集計)。analytics_* ビューと同じく
-- anon / authenticated へは grant しない(ダッシュボードの SQL Editor / service role 専用)。
create or replace view client_errors_summary_7d as
select
  app,
  source,
  message,
  count(*) as occurrences,
  min(created_at) as first_seen,
  max(created_at) as last_seen,
  context ->> 'where' as "where"
from client_errors
where created_at >= now() - interval '7 days'
group by app, source, message, context ->> 'where'
order by occurrences desc, last_seen desc;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on function cleanup_old_logs() from %I', v_role);
      execute format('revoke all on table client_errors_summary_7d from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function cleanup_old_logs() to service_role;
  end if;
end
$$;

-- 以下、analytics_eventsの集計用ビュー。analytics_events自体がSELECTを一切許可しない
-- 書き込み専用ログである(#計測)のと同じ理由で、これらのビューもauthenticated/anon
-- へは意図的にgrantしない。ビューはマイグレーション実行ロール(RLSをバイパスする)の
-- 所有物になるため、Supabase ダッシュボードのSQL Editor/service role接続からの
-- 分析専用とする。
-- 注意: Supabase は新しいテーブル・ビューに anon / authenticated への権限を自動で付ける
-- (default privileges)。「grantしない」だけでは公開されてしまうため、ファイル末尾で
-- 明示的に revoke している。ビューを足したら、そこへ必ず追加すること。

-- analytics_eventsをrecord_id(=記録1件)×セッション単位に再構成したもの。
-- record_flow_started/record_flow_resumedをセッションの開始、
-- record_saved/record_flow_pausedを終了とみなす(src/lib/analytics.tsのtrack呼び出し
-- 箇所と対応)。他のビューはすべてこれを土台にする。
create or replace view analytics_record_flow_sessions as
with tagged_events as (
  select
    ae.*,
    sum(
      case when event_name in ('record_flow_started', 'record_flow_resumed') then 1 else 0 end
    ) over (partition by record_id order by client_ts, id) as session_seq
  from analytics_events ae
  where record_id is not null
)
select
  record_id,
  user_id,
  session_seq,
  min(client_ts) filter (where event_name in ('record_flow_started', 'record_flow_resumed')) as started_at,
  max(client_ts) filter (where event_name in ('record_saved', 'record_flow_paused')) as ended_at,
  bool_or(event_name = 'record_flow_resumed') as is_resume,
  -- 旧名 'push_reminder'(実際はアプリ内リマインド経由)は 'in_app_reminder' として読み替える
  -- (analytics_eventsの元データは書き換えない。列の型はtext・位置は変えない)。
  case max(properties ->> 'entry_point') filter (where event_name = 'record_flow_started')
    when 'push_reminder' then 'in_app_reminder'
    else max(properties ->> 'entry_point') filter (where event_name = 'record_flow_started')
  end as entry_point,
  coalesce(
    max(properties ->> 'is_edit') filter (where event_name = 'record_flow_started'),
    max(properties ->> 'is_edit') filter (where event_name = 'record_saved')
  )::boolean as is_edit,
  max((properties ->> 'date_offset_days')::int) filter (where event_name = 'record_flow_started') as date_offset_days,
  bool_or(event_name = 'record_saved') as saved,
  bool_or(event_name = 'record_flow_paused') as paused,
  max(properties ->> 'reason') filter (where event_name = 'record_flow_paused') as pause_reason,
  count(*) filter (where event_name = 'record_step_viewed') as step_view_count,
  extract(epoch from (
    max(client_ts) filter (where event_name in ('record_saved', 'record_flow_paused'))
    - min(client_ts) filter (where event_name in ('record_flow_started', 'record_flow_resumed'))
  )) as duration_seconds
from tagged_events
group by record_id, user_id, session_seq;

-- 「サッと記録できているか」の主指標。新規記録(is_edit=false)かつ中断なしで完走した
-- セッションの所要時間(秒)を、日別・入り口(entry_point)別に集計する。
create or replace view analytics_flow_duration_daily as
select
  (started_at at time zone 'Asia/Tokyo')::date as day,
  entry_point,
  count(*) as saved_count,
  round(avg(duration_seconds)) as avg_duration_seconds,
  round(percentile_cont(0.5) within group (order by duration_seconds)) as median_duration_seconds,
  round(percentile_cont(0.9) within group (order by duration_seconds)) as p90_duration_seconds
from analytics_record_flow_sessions
where saved and not paused and not is_resume and is_edit is not true
group by day, entry_point
order by day, entry_point;

-- 記録フローの各ステップ到達数の日別集計(離脱率の算出用)。
-- 現行アプリの記録フローは1画面で、record_step_viewedは step = 'form' しか送らない。
-- reached_result / reached_reason は旧フロー(複数画面)の過去データ用に残している
-- (新しいデータでは常に0)。現行の到達数は reached_form を見ること。
-- create or replace view は列の追加だけ許すため、新しい列は末尾に足している。
create or replace view analytics_step_funnel_daily as
select
  (client_ts at time zone 'Asia/Tokyo')::date as day,
  count(*) filter (where event_name = 'record_flow_started') as flow_started,
  count(*) filter (where event_name = 'record_step_viewed' and properties ->> 'step' = 'result') as reached_result,
  count(*) filter (where event_name = 'record_outcome_selected') as outcome_selected,
  count(*) filter (where event_name = 'record_step_viewed' and properties ->> 'step' = 'reason') as reached_reason,
  count(*) filter (where event_name = 'record_saved') as saved,
  count(*) filter (where event_name = 'record_flow_paused') as paused,
  count(*) filter (where event_name = 'record_step_viewed' and properties ->> 'step' = 'form') as reached_form
from analytics_events
group by day
order by day;

-- 離脱(record_flow_paused、戻る/下部ナビでのリセット)の理由別件数と、そのうち
-- record_flow_resumedを伴ったセッションの件数を日別に集計する。戻る/リセットの時点で
-- 下書きも消える仕様(useDraftPersistence)のため、この経路での離脱はほぼ再開されない
-- (resumed_countは通常0に近い想定)。record_flow_resumedはアプリ/タブを閉じて離れた
-- ケース(record_flow_pausedでは検知していない)に対応するため、両者は本来ペアではない。
create or replace view analytics_pause_resume_daily as
select
  (s.started_at at time zone 'Asia/Tokyo')::date as day,
  s.pause_reason,
  count(*) as paused_count,
  count(*) filter (
    where exists (
      select 1
      from analytics_record_flow_sessions later
      where later.record_id = s.record_id
        and later.session_seq > s.session_seq
        and later.is_resume
    )
  ) as resumed_count
from analytics_record_flow_sessions s
where s.paused
group by day, s.pause_reason
order by day, s.pause_reason;

-- 上の analytics_* ビューは anon / authenticated から読めてはならない(user_id・操作時刻を含み、
-- ビューは RLS をバイパスするため、権限が残っていると anon キーだけで全ユーザー分が読める)。
-- ビューの作成後に実行する必要があるので、ファイル末尾に置く。create or replace view は権限を
-- 保つため、毎回の適用後に再度 revoke してよい(冪等)。
-- ロールが無い環境(CI の素のPostgres)でも失敗しないよう、存在するロールだけを対象にする。
do $$
declare
  v_role text;
  v_view text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      foreach v_view in array array[
        'analytics_record_flow_sessions',
        'analytics_flow_duration_daily',
        'analytics_step_funnel_daily',
        'analytics_pause_resume_daily'
      ] loop
        execute format('revoke all on table %I from %I', v_view, v_role);
      end loop;
    end if;
  end loop;
end
$$;

-- 通知のトリガー関数(パートナーの記録・コメントの Push。security definer)は、URL・合言葉を埋め込むため
-- schema.sql ではなく手動の SQL(supabase/partner-notify-trigger.sql・comment-notify-trigger.sql と、よるノートの
-- apps/yoru/supabase/evening-partner-notify-trigger.sql・evening-comment-notify-trigger.sql)で作る。
-- どれもトリガー専用なので、作られていれば、anon / authenticated などから直接呼べる状態にしない(#496)。
-- 本文には触れない(権限を外すだけ)。まだ作られていない環境(CI の素のPostgres など)では何もしない。
-- よるノートの2つもここで扱うのは、アプリの schema.sql には「有れば」の分岐(do ブロック)を書けないため
-- (scripts/db/check-schema-safety.mjs の許可リスト)。
do $$
declare
  v_fn text;
  v_role text;
begin
  foreach v_fn in array array[
    'public.notify_partner_on_new_record()',
    'public.notify_partner_on_new_comment()',
    'public.evening_notify_partner_on_new_record()',
    'public.evening_notify_partner_on_new_comment()'
  ] loop
    if to_regprocedure(v_fn) is not null then
      execute format('revoke all on function %s from public', v_fn);
      foreach v_role in array array['anon', 'authenticated'] loop
        if exists (select 1 from pg_roles where rolname = v_role) then
          execute format('revoke all on function %s from %I', v_fn, v_role);
        end if;
      end loop;
    end if;
  end loop;
end
$$;
