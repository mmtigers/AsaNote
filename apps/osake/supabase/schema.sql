-- お酒ノート固有の表・関数(docs/SPEC.md §8)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノート・ごはんノート・いえノートと同じ Supabase プロジェクトに適用する。
-- 共通表(groups / group_members など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、osake_ で始まる表・関数・トリガーだけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。
--
-- 今は土台(利用者の設定と、見られる範囲の判定)だけ。お酒(osake_drinks)と記録(osake_tastings)は、
-- 実装タスク #3(docs/SPEC.md §13)で足す。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定(自分、または同じグループのメンバー)
-- ---------------------------------------------------------------------
create or replace function osake_can_see_owner(p_owner uuid)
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

revoke all on function osake_can_see_owner(uuid) from public;
revoke all on function osake_can_see_owner(uuid) from anon;
grant execute on function osake_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function osake_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 利用者ごとの設定(呼び名)
-- ---------------------------------------------------------------------
create table if not exists osake_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table osake_user_settings enable row level security;

drop policy if exists "osake_user_settings are readable by self or group members" on osake_user_settings;
drop policy if exists "osake_user_settings are insertable by self" on osake_user_settings;
drop policy if exists "osake_user_settings are updatable by self" on osake_user_settings;
drop policy if exists "osake_user_settings are deletable by self" on osake_user_settings;

create policy "osake_user_settings are readable by self or group members"
  on osake_user_settings for select to authenticated
  using (osake_can_see_owner(user_id));

create policy "osake_user_settings are insertable by self"
  on osake_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "osake_user_settings are updatable by self"
  on osake_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "osake_user_settings are deletable by self"
  on osake_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on osake_user_settings from anon, authenticated;
grant update (display_name) on osake_user_settings to authenticated;

drop trigger if exists osake_user_settings_touch_updated_at on osake_user_settings;
create trigger osake_user_settings_touch_updated_at
  before update on osake_user_settings
  for each row execute function osake_touch_updated_at();
