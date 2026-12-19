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
-- 判定は kaden_can_see_owner() の1か所に集める。家電・できごとなど家の下の行は、親の家が見えるかどうかで決める。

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
set search_path = public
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
-- 家電(裏では社員)。状態(使用中・故障中・手放した)は持たない。できごと(kaden_events)から決める
-- ---------------------------------------------------------------------
create table if not exists kaden_appliances (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  -- 登録順の番号(社員証の No.)。
  no integer not null check (no between 1 and 9999),
  -- カタログのキー(src/lib/catalog.ts)。中身の検査は画面側。
  kind text not null check (kind ~ '^[a-z]{2,20}$'),
  -- 呼び名(例: リビングのエアコン)。空なら、画面はカタログの名前を出す。
  name text check (name is null or char_length(name) <= 20),
  maker text check (maker is null or char_length(maker) <= 40),
  model text check (model is null or char_length(model) <= 40),
  -- 買ったできごとが無いときの、年数の表示用。
  year integer not null check (year between 1900 and 2200),
  usage text not null default 'normal' check (usage in ('low', 'normal', 'high')),
  room text not null check (room in ('kitchen', 'living', 'bath', 'bedroom', 'net')),
  created_at timestamptz not null default now(),
  -- 家の下の行が「同じ家の家電」だけを指せるように、(id, home_id) でも参照できるようにする。
  constraint kaden_appliances_id_home unique (id, home_id)
);

-- v0.2 の表(status・since を持つ)が先にあるときのため。状態は、できごと(kaden_events)から画面が決める。
alter table kaden_appliances add column if not exists name text check (name is null or char_length(name) <= 20);
alter table kaden_appliances add column if not exists maker text check (maker is null or char_length(maker) <= 40);
alter table kaden_appliances add column if not exists model text check (model is null or char_length(model) <= 40);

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
grant update (name, maker, model, year, usage, room) on kaden_appliances to authenticated;

-- ---------------------------------------------------------------------
-- できごと(買った・お手入れした・壊れた・直した・手放した。docs/SPEC.md §3)
-- ---------------------------------------------------------------------
-- 家電の状態(使用中・故障中・手放した)や「前回のお手入れ」は、この表から画面が計算する。
-- v0.2 の kaden_reports / kaden_incidents / kaden_holidays / kaden_thanks / kaden_care は使わなくなった
-- (本番では、中身を確認してから別の手順で消す。この schema.sql では消さない)。
create table if not exists kaden_events (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  appliance_id uuid not null,
  kind text not null check (kind in ('bought', 'care', 'broke', 'repaired', 'disposed')),
  date date not null check (date between '2000-01-01' and '2100-12-31'),
  memo text check (memo is null or char_length(memo) <= 500),
  -- 円。買った・直したのときだけ。
  amount integer check (amount is null or amount between 0 and 9999999),
  shop text check (shop is null or char_length(shop) <= 40),
  -- お手入れの項目(カタログのキー)。お手入れのときだけ。
  care_key text check (care_key is null or care_key ~ '^[a-z_]{2,30}$'),
  -- 保証の期限。買ったときだけ。
  warranty_until date check (warranty_until is null or warranty_until between '2000-01-01' and '2200-12-31'),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint kaden_events_id_home unique (id, home_id),
  constraint kaden_events_appliance foreign key (appliance_id, home_id)
    references kaden_appliances(id, home_id) on delete cascade,
  constraint kaden_events_amount_kind check (amount is null or kind in ('bought', 'repaired')),
  constraint kaden_events_care_key_kind check (care_key is null or kind = 'care'),
  constraint kaden_events_warranty_kind check (warranty_until is null or kind = 'bought')
);

create index if not exists idx_kaden_events_home_date on kaden_events(home_id, date desc);
create index if not exists idx_kaden_events_appliance_date on kaden_events(appliance_id, date desc);

alter table kaden_events enable row level security;

drop policy if exists "kaden_events are readable by those who can see the home" on kaden_events;
drop policy if exists "kaden_events are insertable by those who can see the home" on kaden_events;
drop policy if exists "kaden_events are updatable by those who can see the home" on kaden_events;
drop policy if exists "kaden_events are deletable by those who can see the home" on kaden_events;

create policy "kaden_events are readable by those who can see the home"
  on kaden_events for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_events.home_id));

create policy "kaden_events are insertable by those who can see the home"
  on kaden_events for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from kaden_homes h where h.id = kaden_events.home_id));

create policy "kaden_events are updatable by those who can see the home"
  on kaden_events for update to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_events.home_id))
  with check (exists (select 1 from kaden_homes h where h.id = kaden_events.home_id));

create policy "kaden_events are deletable by those who can see the home"
  on kaden_events for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_events.home_id));

-- 種類・家電・家・書いた人は直させない。直せるのは中身だけ。
revoke update on kaden_events from anon, authenticated;
grant update (date, memo, amount, shop, care_key, warranty_until) on kaden_events to authenticated;

-- ---------------------------------------------------------------------
-- できごとの写真(レシート・保証書など)。1件に3枚まで
-- ---------------------------------------------------------------------
-- 置き場所は `<足した人の id>/<できごとの id>/<写真の id>.jpg`(Storage の kaden-photos)。
-- 端末は、写真を先に送ってから行を作る。消すときは、写真の実体を先に消してから行を消す。
create table if not exists kaden_event_photos (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references kaden_homes(id) on delete cascade,
  event_id uuid not null,
  path text not null check (char_length(path) <= 200),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint kaden_event_photos_event foreign key (event_id, home_id)
    references kaden_events(id, home_id) on delete cascade,
  constraint kaden_event_photos_path_unique unique (path),
  constraint kaden_event_photos_path_shape check (
    created_by is null or path = created_by::text || '/' || event_id::text || '/' || id::text || '.jpg'
  )
);

create index if not exists idx_kaden_event_photos_event on kaden_event_photos(event_id);

alter table kaden_event_photos enable row level security;

drop policy if exists "kaden_event_photos are readable by those who can see the home" on kaden_event_photos;
drop policy if exists "kaden_event_photos are insertable by those who can see the home" on kaden_event_photos;
drop policy if exists "kaden_event_photos are deletable by those who can see the home" on kaden_event_photos;

create policy "kaden_event_photos are readable by those who can see the home"
  on kaden_event_photos for select to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_event_photos.home_id));

create policy "kaden_event_photos are insertable by those who can see the home"
  on kaden_event_photos for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from kaden_homes h where h.id = kaden_event_photos.home_id));

create policy "kaden_event_photos are deletable by those who can see the home"
  on kaden_event_photos for delete to authenticated
  using (exists (select 1 from kaden_homes h where h.id = kaden_event_photos.home_id));

revoke update on kaden_event_photos from anon, authenticated;

-- 1件のできごとに付けられる写真は3枚まで。
create or replace function kaden_limit_event_photos()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform 1 from kaden_events where id = new.event_id for no key update;
  if (select count(*) from kaden_event_photos where event_id = new.event_id) >= 3 then
    raise exception 'kaden_event_photos: 1つのできごとに付けられる写真は3枚までです' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists kaden_event_photos_limit on kaden_event_photos;
create trigger kaden_event_photos_limit
  before insert on kaden_event_photos
  for each row execute function kaden_limit_event_photos();

-- ---------------------------------------------------------------------
-- 写真の実体(Storage。非公開のバケット)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('kaden-photos', 'kaden-photos', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists kaden_event_photos_storage_cleanup on kaden_event_photos;
create trigger kaden_event_photos_storage_cleanup
  after update of path or delete on kaden_event_photos
  for each row execute function storage_cleanup_enqueue('kaden-photos', 'path');

create or replace function kaden_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from kaden_event_photos where path = p_name);
$$;

revoke all on function kaden_storage_path_in_use(text) from public;
revoke all on function kaden_storage_path_in_use(text) from anon;
grant execute on function kaden_storage_path_in_use(text) to authenticated;

drop policy if exists "kaden photos are readable by those who can see the event or unused own" on storage.objects;
drop policy if exists "kaden photos are uploadable into own folder" on storage.objects;
drop policy if exists "kaden photos are deletable by those who can see the event or unused own" on storage.objects;

-- 見られるのは、見られる家のできごとが使っている写真(行の RLS を通す)と、自分のフォルダにあって
-- どの行も使っていない写真(保存に失敗したときの後始末)。
create policy "kaden photos are readable by those who can see the event or unused own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'kaden-photos'
    and (
      exists (select 1 from kaden_event_photos p where p.path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not kaden_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない。
create policy "kaden photos are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'kaden-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "kaden photos are deletable by those who can see the event or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'kaden-photos'
    and (
      exists (select 1 from kaden_event_photos p where p.path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not kaden_storage_path_in_use(name)
      )
    )
  );

-- ---------------------------------------------------------------------
-- 家族を抜けたとき、抜ける人が作った家を残るメンバーへ移す(いえノートと同じ考え方)
-- ---------------------------------------------------------------------
-- 移す先は、同じグループに残るメンバーのうち最も早く参加した人。残る人がいなければ何もしない。
-- 家電・できごとなどは家に付いたまま動かない。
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
