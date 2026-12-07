-- かでんノート固有の表・関数(docs/SPEC.md §9.3)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノート・ごはんノート・いえノートと同じ Supabase プロジェクトに適用する。
-- 共通表(groups / group_members など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、kaden_ で始まる表・関数・トリガーだけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する。例外は、group_members の上のトリガー
-- kaden_transfer_homes_on_group_leave 1つだけ)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。
--
-- 見られる範囲の考え方(いえノート・ごはんノートと同じ): 家は「作った人本人と、同じグループのメンバー」が見られ、直せる。
-- 判定は kaden_can_see_owner() の1か所に集める。家電・きろくなど家の下の行は、親の家が見えるかどうかで決める。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定
-- ---------------------------------------------------------------------
create or replace function kaden_can_see_owner(p_owner uuid)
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

revoke all on function kaden_can_see_owner(uuid) from public;
revoke all on function kaden_can_see_owner(uuid) from anon;
grant execute on function kaden_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function kaden_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 家(株式会社〇〇家)
-- ---------------------------------------------------------------------
create table if not exists kaden_homes (
  -- 端末で決めて送る(再試行しても同じ行になり、二重に作られない)。
  id uuid primary key default gen_random_uuid(),
  -- 作った人。見られる範囲はこの人で決まる。家族を抜けるときは、残るメンバーへ移る(下のトリガー)。
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 20 and name ~ '[^[:space:]]'),
  president text not null check (char_length(president) between 1 and 20 and president ~ '[^[:space:]]'),
  family integer not null default 4 check (family between 1 and 8),
  wage integer not null default 1100 check (wage between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kaden_homes_created_by on kaden_homes(created_by);

alter table kaden_homes enable row level security;

drop policy if exists "kaden_homes are readable by owner or group members" on kaden_homes;
drop policy if exists "kaden_homes are insertable by self" on kaden_homes;
drop policy if exists "kaden_homes are updatable by owner or group members" on kaden_homes;
drop policy if exists "kaden_homes are deletable by owner or group members" on kaden_homes;

create policy "kaden_homes are readable by owner or group members"
  on kaden_homes for select to authenticated
  using (kaden_can_see_owner(created_by));

create policy "kaden_homes are insertable by self"
  on kaden_homes for insert to authenticated
  with check (created_by = auth.uid());

create policy "kaden_homes are updatable by owner or group members"
  on kaden_homes for update to authenticated
  using (kaden_can_see_owner(created_by))
  with check (kaden_can_see_owner(created_by));

create policy "kaden_homes are deletable by owner or group members"
  on kaden_homes for delete to authenticated
  using (kaden_can_see_owner(created_by));

-- 画面から直せる列だけを更新できるようにする(作った人を書き換えさせない)。
revoke update on kaden_homes from anon, authenticated;
grant update (name, president, family, wage) on kaden_homes to authenticated;

drop trigger if exists kaden_homes_touch_updated_at on kaden_homes;
create trigger kaden_homes_touch_updated_at
  before update on kaden_homes
  for each row execute function kaden_touch_updated_at();

-- ---------------------------------------------------------------------
-- 家電(裏では社員)
-- ---------------------------------------------------------------------
create table if not exists kaden_appliances (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  -- 登録順の番号(社員証の No.)。
  no integer not null check (no between 1 and 9999),
  -- カタログのキー(src/lib/catalog.ts)。中身の検査は画面側。
  kind text not null check (kind ~ '^[a-z]{2,20}$'),
  year integer not null check (year between 1900 and 2200),
  usage text not null default 'normal' check (usage in ('low', 'normal', 'high')),
  room text not null check (room in ('kitchen', 'living', 'bath', 'bedroom', 'net')),
  status text not null default 'active' check (status in ('active', 'hospital', 'storage', 'retired')),
  -- status になった日。使っているときは null。
  since date,
  created_at timestamptz not null default now(),
  -- 家の下の行が「同じ家の家電」だけを指せるように、(id, home_id) でも参照できるようにする。
  constraint kaden_appliances_id_home unique (id, home_id),
  constraint kaden_appliances_since_with_status check ((status = 'active') = (since is null))
);

create index if not exists idx_kaden_appliances_home on kaden_appliances(home_id);

alter table kaden_appliances enable row level security;

drop policy if exists "kaden_appliances are readable by those who can see the home" on kaden_appliances;
drop policy if exists "kaden_appliances are insertable by those who can see the home" on kaden_appliances;
drop policy if exists "kaden_appliances are updatable by those who can see the home" on kaden_appliances;
drop policy if exists "kaden_appliances are deletable by those who can see the home" on kaden_appliances;

create policy "kaden_appliances are readable by those who can see the home"
  on kaden_appliances for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_appliances.home_id));

create policy "kaden_appliances are insertable by those who can see the home"
  on kaden_appliances for insert to authenticated
  with check (exists (select 1 from kaden_homes h where h.id = kaden_appliances.home_id));

create policy "kaden_appliances are updatable by those who can see the home"
  on kaden_appliances for update to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_appliances.home_id))
  with check (exists (select 1 from kaden_homes h where h.id = kaden_appliances.home_id));

create policy "kaden_appliances are deletable by those who can see the home"
  on kaden_appliances for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_appliances.home_id));

-- 種類・番号・家は付け替えさせない。
revoke update on kaden_appliances from anon, authenticated;
grant update (year, usage, room, status, since) on kaden_appliances to authenticated;

-- ---------------------------------------------------------------------
-- きろく(がんばった・おやすみ・ひとこと)。足すか消すだけ
-- ---------------------------------------------------------------------
create table if not exists kaden_reports (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  appliance_id uuid not null,
  date date not null,
  kind text not null check (kind in ('extra', 'off', 'tattle')),
  -- kind が tattle のとき、記録の種類(src/lib/catalog.ts の Tattle.k)。
  tk text check (tk is null or tk ~ '^[a-z_]{2,30}$'),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint kaden_reports_tk_with_kind check ((kind = 'tattle') = (tk is not null)),
  constraint kaden_reports_appliance foreign key (appliance_id, home_id)
    references kaden_appliances(id, home_id) on delete cascade
);

create index if not exists idx_kaden_reports_home_date on kaden_reports(home_id, date);

alter table kaden_reports enable row level security;

drop policy if exists "kaden_reports are readable by those who can see the home" on kaden_reports;
drop policy if exists "kaden_reports are insertable by those who can see the home" on kaden_reports;
drop policy if exists "kaden_reports are deletable by those who can see the home" on kaden_reports;

create policy "kaden_reports are readable by those who can see the home"
  on kaden_reports for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_reports.home_id));

create policy "kaden_reports are insertable by those who can see the home"
  on kaden_reports for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from kaden_homes h where h.id = kaden_reports.home_id));

create policy "kaden_reports are deletable by those who can see the home"
  on kaden_reports for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_reports.home_id));

-- きろくは直さない(足すか消す)。
revoke update on kaden_reports from anon, authenticated;

-- ---------------------------------------------------------------------
-- できごと。直せるのは「どうするか」(pick)だけ
-- ---------------------------------------------------------------------
create table if not exists kaden_incidents (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  appliance_id uuid not null,
  tpl text not null check (tpl ~ '^[a-z]{2,20}$'),
  date date not null,
  -- 選んだ選択肢(0〜3)。まだなら null。
  pick smallint check (pick between 0 and 3),
  created_at timestamptz not null default now(),
  constraint kaden_incidents_appliance foreign key (appliance_id, home_id)
    references kaden_appliances(id, home_id) on delete cascade
);

create index if not exists idx_kaden_incidents_home on kaden_incidents(home_id);

alter table kaden_incidents enable row level security;

drop policy if exists "kaden_incidents are readable by those who can see the home" on kaden_incidents;
drop policy if exists "kaden_incidents are insertable by those who can see the home" on kaden_incidents;
drop policy if exists "kaden_incidents are updatable by those who can see the home" on kaden_incidents;
drop policy if exists "kaden_incidents are deletable by those who can see the home" on kaden_incidents;

create policy "kaden_incidents are readable by those who can see the home"
  on kaden_incidents for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_incidents.home_id));

create policy "kaden_incidents are insertable by those who can see the home"
  on kaden_incidents for insert to authenticated
  with check (exists (select 1 from kaden_homes h where h.id = kaden_incidents.home_id));

create policy "kaden_incidents are updatable by those who can see the home"
  on kaden_incidents for update to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_incidents.home_id))
  with check (exists (select 1 from kaden_homes h where h.id = kaden_incidents.home_id));

create policy "kaden_incidents are deletable by those who can see the home"
  on kaden_incidents for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_incidents.home_id));

revoke update on kaden_incidents from anon, authenticated;
grant update (pick) on kaden_incidents to authenticated;

-- ---------------------------------------------------------------------
-- 家族旅行(その間はみんなおやすみ)
-- ---------------------------------------------------------------------
create table if not exists kaden_holidays (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  from_date date not null,
  to_date date not null,
  created_at timestamptz not null default now(),
  constraint kaden_holidays_range check (from_date <= to_date)
);

alter table kaden_holidays enable row level security;

drop policy if exists "kaden_holidays are readable by those who can see the home" on kaden_holidays;
drop policy if exists "kaden_holidays are insertable by those who can see the home" on kaden_holidays;
drop policy if exists "kaden_holidays are deletable by those who can see the home" on kaden_holidays;

create policy "kaden_holidays are readable by those who can see the home"
  on kaden_holidays for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_holidays.home_id));

create policy "kaden_holidays are insertable by those who can see the home"
  on kaden_holidays for insert to authenticated
  with check (exists (select 1 from kaden_homes h where h.id = kaden_holidays.home_id));

create policy "kaden_holidays are deletable by those who can see the home"
  on kaden_holidays for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_holidays.home_id));

revoke update on kaden_holidays from anon, authenticated;

-- ---------------------------------------------------------------------
-- 「ありがとう」を伝えた月
-- ---------------------------------------------------------------------
create table if not exists kaden_thanks (
  home_id uuid not null references kaden_homes(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  created_at timestamptz not null default now(),
  primary key (home_id, month)
);

alter table kaden_thanks enable row level security;

drop policy if exists "kaden_thanks are readable by those who can see the home" on kaden_thanks;
drop policy if exists "kaden_thanks are insertable by those who can see the home" on kaden_thanks;
drop policy if exists "kaden_thanks are deletable by those who can see the home" on kaden_thanks;

create policy "kaden_thanks are readable by those who can see the home"
  on kaden_thanks for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_thanks.home_id));

create policy "kaden_thanks are insertable by those who can see the home"
  on kaden_thanks for insert to authenticated
  with check (exists (select 1 from kaden_homes h where h.id = kaden_thanks.home_id));

create policy "kaden_thanks are deletable by those who can see the home"
  on kaden_thanks for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_thanks.home_id));

revoke update on kaden_thanks from anon, authenticated;

-- ---------------------------------------------------------------------
-- お手入れの最後にやった日(家電×お手入れの種類で1つ)
-- ---------------------------------------------------------------------
create table if not exists kaden_care (
  appliance_id uuid not null,
  care_key text not null check (care_key ~ '^[a-z]{2,20}$'),
  home_id uuid not null,
  last_done date not null,
  updated_at timestamptz not null default now(),
  primary key (appliance_id, care_key),
  constraint kaden_care_appliance foreign key (appliance_id, home_id)
    references kaden_appliances(id, home_id) on delete cascade
);

alter table kaden_care enable row level security;

drop policy if exists "kaden_care is readable by those who can see the home" on kaden_care;
drop policy if exists "kaden_care is insertable by those who can see the home" on kaden_care;
drop policy if exists "kaden_care is updatable by those who can see the home" on kaden_care;
drop policy if exists "kaden_care is deletable by those who can see the home" on kaden_care;

create policy "kaden_care is readable by those who can see the home"
  on kaden_care for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_care.home_id));

create policy "kaden_care is insertable by those who can see the home"
  on kaden_care for insert to authenticated
  with check (exists (select 1 from kaden_homes h where h.id = kaden_care.home_id));

create policy "kaden_care is updatable by those who can see the home"
  on kaden_care for update to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_care.home_id))
  with check (exists (select 1 from kaden_homes h where h.id = kaden_care.home_id));

create policy "kaden_care is deletable by those who can see the home"
  on kaden_care for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_care.home_id));

revoke update on kaden_care from anon, authenticated;
grant update (last_done) on kaden_care to authenticated;

drop trigger if exists kaden_care_touch_updated_at on kaden_care;
create trigger kaden_care_touch_updated_at
  before update on kaden_care
  for each row execute function kaden_touch_updated_at();

-- ---------------------------------------------------------------------
-- 家族を抜けたとき、抜ける人が作った家を残るメンバーへ移す(いえノートと同じ考え方)
-- ---------------------------------------------------------------------
-- 移す先は、同じグループに残るメンバーのうち最も早く参加した人。残る人がいなければ何もしない。
-- 家電・きろくなどは家に付いたまま動かない。
create or replace function kaden_transfer_homes_on_group_leave()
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

  update kaden_homes
  set created_by = v_new_owner
  where created_by = old.user_id;

  return old;
end;
$$;

revoke all on function kaden_transfer_homes_on_group_leave() from public;
revoke all on function kaden_transfer_homes_on_group_leave() from anon, authenticated;

drop trigger if exists kaden_transfer_homes_on_group_leave on group_members;
create trigger kaden_transfer_homes_on_group_leave
  before delete on group_members
  for each row execute function kaden_transfer_homes_on_group_leave();
