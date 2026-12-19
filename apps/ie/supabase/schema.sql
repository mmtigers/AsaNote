-- いえノート固有の表・関数(docs/SPEC.md §8)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノート・ごはんノートと同じ Supabase プロジェクトに適用する。
-- 共通表(groups / group_members など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、ie_ で始まる表・関数・トリガーだけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する。例外は、group_members の上のトリガー
-- ie_transfer_items_on_group_leave 1つだけ)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。
--
-- 見られる範囲の考え方(ごはんノート・ゆめノートと同じ): 項目は「作った人本人と、同じグループのメンバー」が見られ、直せる。
-- 判定は ie_can_see_owner() の1か所に集める。チェック・メモは、親の項目が見えるかどうかで決める。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定
-- ---------------------------------------------------------------------
create or replace function ie_can_see_owner(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_owner is not null
    and auth.uid() is not null
    and (
      p_owner = auth.uid()
      or exists (
        select 1
        from group_members me
        join group_members them on them.group_id = me.group_id
        where me.user_id = auth.uid()
          and them.user_id = p_owner
      )
    );
$$;

revoke all on function ie_can_see_owner(uuid) from public;
revoke all on function ie_can_see_owner(uuid) from anon;
grant execute on function ie_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function ie_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 利用者ごとの設定(呼び名)
-- ---------------------------------------------------------------------
create table if not exists ie_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table ie_user_settings enable row level security;

drop policy if exists "ie_user_settings are readable by self or group members" on ie_user_settings;
drop policy if exists "ie_user_settings are insertable by self" on ie_user_settings;
drop policy if exists "ie_user_settings are updatable by self" on ie_user_settings;
drop policy if exists "ie_user_settings are deletable by self" on ie_user_settings;

create policy "ie_user_settings are readable by self or group members"
  on ie_user_settings for select to authenticated
  using (ie_can_see_owner(user_id));

create policy "ie_user_settings are insertable by self"
  on ie_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "ie_user_settings are updatable by self"
  on ie_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "ie_user_settings are deletable by self"
  on ie_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on ie_user_settings from anon, authenticated;
grant update (display_name) on ie_user_settings to authenticated;

drop trigger if exists ie_user_settings_touch_updated_at on ie_user_settings;
create trigger ie_user_settings_touch_updated_at
  before update on ie_user_settings
  for each row execute function ie_touch_updated_at();

-- ---------------------------------------------------------------------
-- 項目(毎年のこと)。月を1つ持つ
-- ---------------------------------------------------------------------
create table if not exists ie_items (
  -- 端末で決めて送る(再試行しても同じ行になり、二重に足されない)。
  id uuid primary key default gen_random_uuid(),
  -- 作った人。見られる範囲はこの人で決まる。家族を抜けるときは、残るメンバーへ移る(下のトリガー)。
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 30 and title ~ '[^[:space:]]'),
  month integer not null check (month between 1 and 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ie_items_created_by on ie_items(created_by);

alter table ie_items enable row level security;

drop policy if exists "ie_items are readable by owner or group members" on ie_items;
drop policy if exists "ie_items are insertable by self" on ie_items;
drop policy if exists "ie_items are updatable by owner or group members" on ie_items;
drop policy if exists "ie_items are deletable by owner or group members" on ie_items;

create policy "ie_items are readable by owner or group members"
  on ie_items for select to authenticated
  using (ie_can_see_owner(created_by));

create policy "ie_items are insertable by self"
  on ie_items for insert to authenticated
  with check (created_by = auth.uid());

create policy "ie_items are updatable by owner or group members"
  on ie_items for update to authenticated
  using (ie_can_see_owner(created_by))
  with check (ie_can_see_owner(created_by));

create policy "ie_items are deletable by owner or group members"
  on ie_items for delete to authenticated
  using (ie_can_see_owner(created_by));

-- 画面から直せる列だけを更新できるようにする(作った人を書き換えさせない)。
revoke update on ie_items from anon, authenticated;
grant update (title, month) on ie_items to authenticated;

drop trigger if exists ie_items_touch_updated_at on ie_items;
create trigger ie_items_touch_updated_at
  before update on ie_items
  for each row execute function ie_touch_updated_at();

-- ---------------------------------------------------------------------
-- チェック(その年のやること)。年ごとに持つ
-- ---------------------------------------------------------------------
create table if not exists ie_checks (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references ie_items(id) on delete cascade,
  year integer not null check (year between 2000 and 2999),
  text text not null check (char_length(text) between 1 and 60 and text ~ '[^[:space:]]'),
  sort integer not null default 0 check (sort between 0 and 999),
  -- 済ませた日。null ならまだ。
  done_on date,
  done_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  -- 年またぎの写しを二重に作らない(ie_roll_year を何度呼んでも同じ結果)。
  constraint ie_checks_item_year_sort unique (item_id, year, sort)
);

alter table ie_checks enable row level security;

drop policy if exists "ie_checks are readable by those who can see the item" on ie_checks;
drop policy if exists "ie_checks are insertable by those who can see the item" on ie_checks;
drop policy if exists "ie_checks are updatable by those who can see the item" on ie_checks;
drop policy if exists "ie_checks are deletable by those who can see the item" on ie_checks;

create policy "ie_checks are readable by those who can see the item"
  on ie_checks for select to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_checks.item_id));

create policy "ie_checks are insertable by those who can see the item"
  on ie_checks for insert to authenticated
  with check (exists (select 1 from ie_items i where i.id = ie_checks.item_id));

create policy "ie_checks are updatable by those who can see the item"
  on ie_checks for update to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_checks.item_id))
  with check (exists (select 1 from ie_items i where i.id = ie_checks.item_id));

create policy "ie_checks are deletable by those who can see the item"
  on ie_checks for delete to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_checks.item_id));

-- 済み印(done_on・done_by)と文言・並びだけ直せる。項目・年は付け替えさせない。
revoke update on ie_checks from anon, authenticated;
grant update (text, sort, done_on, done_by) on ie_checks to authenticated;

-- 済ませた人(done_by)は、済みにした本人に固定する(メモの updated_by と同じ考え方。#495)。
-- 画面は、チェックしたときに自分を入れるだけで、ほかの家族の代わりに入れる機能は無い(SPEC §4「済ませた日・済ませた人: チェックしたとき自動」)。
--   まだ(done_on が空)にしたら、済ませた人も空にする。
--   まだ → 済み(作るときに済みを含む)にしたら、その操作をした人にする。
--   済みのまま(文言・並びの変更など)は、前の値を保つ(ほかの家族が文言を直しても、済ませた人は変わらない)。
-- service role など、ログインした利用者でない操作(auth.uid() が無い)には手を出さない。既存の行は変えない。
create or replace function ie_checks_set_done_by()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.done_on is null then
    new.done_by := null;
  elsif tg_op = 'INSERT' or old.done_on is null then
    new.done_by := auth.uid();
  else
    new.done_by := old.done_by;
  end if;

  return new;
end;
$$;

drop trigger if exists ie_checks_set_done_by on ie_checks;
create trigger ie_checks_set_done_by
  before insert or update on ie_checks
  for each row execute function ie_checks_set_done_by();

-- ---------------------------------------------------------------------
-- メモ(その年の自由なメモ)。項目×年で1つ
-- ---------------------------------------------------------------------
create table if not exists ie_memos (
  item_id uuid not null references ie_items(id) on delete cascade,
  year integer not null check (year between 2000 and 2999),
  body text not null default '' check (char_length(body) <= 2000),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (item_id, year)
);

alter table ie_memos enable row level security;

drop policy if exists "ie_memos are readable by those who can see the item" on ie_memos;
drop policy if exists "ie_memos are insertable by those who can see the item" on ie_memos;
drop policy if exists "ie_memos are updatable by those who can see the item" on ie_memos;
drop policy if exists "ie_memos are deletable by those who can see the item" on ie_memos;

create policy "ie_memos are readable by those who can see the item"
  on ie_memos for select to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_memos.item_id));

create policy "ie_memos are insertable by those who can see the item"
  on ie_memos for insert to authenticated
  with check (updated_by = auth.uid() and exists (select 1 from ie_items i where i.id = ie_memos.item_id));

create policy "ie_memos are updatable by those who can see the item"
  on ie_memos for update to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_memos.item_id))
  with check (updated_by = auth.uid() and exists (select 1 from ie_items i where i.id = ie_memos.item_id));

create policy "ie_memos are deletable by those who can see the item"
  on ie_memos for delete to authenticated
  using (exists (select 1 from ie_items i where i.id = ie_memos.item_id));

revoke update on ie_memos from anon, authenticated;
grant update (body, updated_by) on ie_memos to authenticated;

create or replace function ie_memos_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists ie_memos_touch on ie_memos;
create trigger ie_memos_touch
  before update on ie_memos
  for each row execute function ie_memos_touch();

-- ---------------------------------------------------------------------
-- 年またぎ(SPEC §4): 今年のチェックがまだ無い項目に、いちばん新しい年のチェックを(未チェックで)写す
-- ---------------------------------------------------------------------
-- 呼んだ人に見える項目だけが対象(security invoker。RLS がそのままかかる)。
-- 今年の分がすでにある項目には何もしない。同時に呼ばれても (item_id, year, sort) の一意制約で二重にならない。
-- 写した行数を返す。
create or replace function ie_roll_year(p_year integer)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_year is null or p_year not between 2000 and 2999 then
    raise exception 'invalid year';
  end if;

  with src as (
    select i.id as item_id, max(c.year) as year
    from ie_items i
    join ie_checks c on c.item_id = i.id and c.year < p_year
    where not exists (select 1 from ie_checks t where t.item_id = i.id and t.year = p_year)
    group by i.id
  ),
  ins as (
    insert into ie_checks (item_id, year, text, sort)
    select c.item_id, p_year, c.text, c.sort
    from src
    join ie_checks c on c.item_id = src.item_id and c.year = src.year
    on conflict (item_id, year, sort) do nothing
    returning 1
  )
  select count(*) into v_count from ins;

  return v_count;
end;
$$;

revoke all on function ie_roll_year(integer) from public;
revoke all on function ie_roll_year(integer) from anon;
grant execute on function ie_roll_year(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 家族を抜けたとき、抜ける人が作った項目を残るメンバーへ移す(ごはんノートと同じ考え方)
-- ---------------------------------------------------------------------
-- 移す先は、同じグループに残るメンバーのうち最も早く参加した人。残る人がいなければ何もしない。
-- チェック・メモは項目に付いたまま動かない。
create or replace function ie_transfer_items_on_group_leave()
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

  update ie_items
  set created_by = v_new_owner
  where created_by = old.user_id;

  return old;
end;
$$;

revoke all on function ie_transfer_items_on_group_leave() from public;
revoke all on function ie_transfer_items_on_group_leave() from anon, authenticated;

drop trigger if exists ie_transfer_items_on_group_leave on group_members;
create trigger ie_transfer_items_on_group_leave
  before delete on group_members
  for each row execute function ie_transfer_items_on_group_leave();
