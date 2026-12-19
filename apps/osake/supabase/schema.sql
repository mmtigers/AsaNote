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
-- 利用者の設定(osake_user_settings)、お酒(osake_drinks)、記録(osake_tastings)、ラベルの写真のバケット(osake-labels)。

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

-- ---------------------------------------------------------------------
-- お酒(docs/SPEC.md §4・§8)
-- ---------------------------------------------------------------------
-- 見えるのは「登録した本人」か、「家族にも見せる(shared)にして、同じ家族グループにいる人」。
-- 産地の候補(origin_region)は、アプリの中の固定のリスト(src/lib/origins.ts)に持つので、ここでは文字数だけ見る。
create table if not exists osake_drinks (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('sake', 'wine', 'beer', 'spirits')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- ワインの色(ワインのときだけ)。
  wine_color text check (wine_color is null or wine_color in ('red', 'white', 'rose', 'sparkling')),
  -- 産地の国: ISO 3166 の数字3桁。スコットランドだけは 'sct'(イギリスと分けて数える。SPEC §4.1)。
  origin_country text check (origin_country is null or origin_country ~ '^([0-9]{3}|sct)$'),
  -- 都道府県(01〜47)。日本(392)のときだけ。
  origin_pref text check (origin_pref is null or origin_pref ~ '^(0[1-9]|[1-3][0-9]|4[0-7])$'),
  origin_region text check (origin_region is null or char_length(origin_region) between 1 and 30),
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint osake_drinks_wine_color_only_wine check (wine_color is null or kind = 'wine'),
  constraint osake_drinks_pref_only_japan check (origin_pref is null or origin_country = '392')
);

create index if not exists idx_osake_drinks_owner on osake_drinks(created_by, created_at desc);
create index if not exists idx_osake_drinks_shared on osake_drinks(created_by) where shared;

alter table osake_drinks enable row level security;

-- 記録の側(osake_tastings)と、Storage の写真が「親のお酒が見えるか」を調べるための関数。
-- 行の RLS を通さず(security definer)、見える条件をここ1か所に集める。
create or replace function osake_can_see_drink(p_drink uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from osake_drinks d
      where d.id = p_drink
        and (d.created_by = auth.uid() or (d.shared and osake_can_see_owner(d.created_by)))
    );
$$;

revoke all on function osake_can_see_drink(uuid) from public;
revoke all on function osake_can_see_drink(uuid) from anon;
grant execute on function osake_can_see_drink(uuid) to authenticated;

drop policy if exists "osake_drinks are readable by owner or shared group members" on osake_drinks;
drop policy if exists "osake_drinks are insertable by self" on osake_drinks;
drop policy if exists "osake_drinks are updatable by owner" on osake_drinks;
drop policy if exists "osake_drinks are deletable by owner" on osake_drinks;

create policy "osake_drinks are readable by owner or shared group members"
  on osake_drinks for select to authenticated
  using (created_by = auth.uid() or (shared and osake_can_see_owner(created_by)));

create policy "osake_drinks are insertable by self"
  on osake_drinks for insert to authenticated
  with check (created_by = auth.uid());

-- 直す・共有を切り替える・消すのは、登録した本人だけ(共有されても家族は直せない)。
create policy "osake_drinks are updatable by owner"
  on osake_drinks for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "osake_drinks are deletable by owner"
  on osake_drinks for delete to authenticated
  using (created_by = auth.uid());

-- 画面から直せる列だけ。created_by・created_at などは書き換えさせない。
revoke update on osake_drinks from anon, authenticated;
grant update (kind, name, wine_color, origin_country, origin_pref, origin_region, shared)
  on osake_drinks to authenticated;

drop trigger if exists osake_drinks_touch_updated_at on osake_drinks;
create trigger osake_drinks_touch_updated_at
  before update on osake_drinks
  for each row execute function osake_touch_updated_at();

-- ---------------------------------------------------------------------
-- 記録(1回飲むごとに1つ。docs/SPEC.md §4・§8)
-- ---------------------------------------------------------------------
-- 評価は人ごと。共有されたお酒には、家族それぞれが自分の記録を足す。
-- 直す・消すのは、その記録を付けた本人だけ。お酒が消えたら、記録も一緒に消える。
create table if not exists osake_tastings (
  id uuid primary key default gen_random_uuid(),
  drink_id uuid not null references osake_drinks(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tasted_on date not null default current_date,
  -- どうだった?: 1 また飲みたい / 2 ふつう / 3 もういい
  rating smallint not null check (rating between 1 and 3),
  -- 飲みごたえ(軽い 1 … しっかり 5)
  body smallint not null check (body between 1 and 5),
  -- 種類ごとの味(日本酒は甘口 1 … 辛口 5。ほかは ひかえめ 1 … 強め 5)
  axis smallint not null check (axis between 1 and 5),
  -- どれくらい: 1 1杯 / 2 2〜3杯 / 3 たくさん
  cups smallint not null default 1 check (cups between 1 and 3),
  scene text not null default 'home' check (scene in ('home', 'out', 'trip', 'gift')),
  memo text check (memo is null or char_length(memo) <= 500),
  -- ラベルの写真(バケット osake-labels の中のパス)。`<記録した人の id>/<お酒の id>/<記録の id>.jpg`。
  photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  created_at timestamptz not null default now(),
  constraint osake_tastings_photo_owner_check check (
    photo_path is null
    or photo_path = created_by::text || '/' || drink_id::text || '/' || id::text || '.jpg'
  )
);

create index if not exists idx_osake_tastings_drink on osake_tastings(drink_id, tasted_on desc);
create index if not exists idx_osake_tastings_owner on osake_tastings(created_by, tasted_on desc);
create index if not exists idx_osake_tastings_photo_path on osake_tastings(photo_path);

alter table osake_tastings enable row level security;

drop policy if exists "osake_tastings are readable when the drink is visible" on osake_tastings;
drop policy if exists "osake_tastings are insertable by self on a visible drink" on osake_tastings;
drop policy if exists "osake_tastings are updatable by author" on osake_tastings;
drop policy if exists "osake_tastings are deletable by author" on osake_tastings;

create policy "osake_tastings are readable when the drink is visible"
  on osake_tastings for select to authenticated
  using (osake_can_see_drink(drink_id));

create policy "osake_tastings are insertable by self on a visible drink"
  on osake_tastings for insert to authenticated
  with check (created_by = auth.uid() and osake_can_see_drink(drink_id));

create policy "osake_tastings are updatable by author"
  on osake_tastings for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "osake_tastings are deletable by author"
  on osake_tastings for delete to authenticated
  using (created_by = auth.uid());

-- drink_id・created_by・created_at は書き換えさせない(別のお酒へ付け替えない)。
revoke update on osake_tastings from anon, authenticated;
grant update (tasted_on, rating, body, axis, cups, scene, memo, photo_path)
  on osake_tastings to authenticated;

-- ---------------------------------------------------------------------
-- ラベルの写真の実体(Storage。非公開のバケット。SPEC §8)
-- ---------------------------------------------------------------------
-- 置き場所は `<記録した人の id>/<お酒の id>/<記録の id>.jpg`。
-- 端末は、写真を先に送ってから行を作る(行があるのに写真が無い、を作らない)。
-- 消すときは、行を先に消し、消せたら自分のフォルダの写真の実体を消す(#492)。家族が付けた写真と、連鎖で消えた行の写真は、
-- 下のトリガーで「消す予定」に入れ、Edge Function(cleanup-storage)が後で消す。
insert into storage.buckets (id, name, public)
values ('osake-labels', 'osake-labels', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists osake_tastings_storage_cleanup on osake_tastings;
create trigger osake_tastings_storage_cleanup
  after update of photo_path or delete on osake_tastings
  for each row execute function storage_cleanup_enqueue('osake-labels', 'photo_path');

create or replace function osake_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from osake_tastings where photo_path = p_name);
$$;

revoke all on function osake_storage_path_in_use(text) from public;
revoke all on function osake_storage_path_in_use(text) from anon;
grant execute on function osake_storage_path_in_use(text) to authenticated;

drop policy if exists "osake labels are readable by those who can see the tasting or unused own" on storage.objects;
drop policy if exists "osake labels are uploadable into own folder" on storage.objects;
drop policy if exists "osake labels are deletable by author or unused own" on storage.objects;

-- 見られるのは、見られる記録が使っている写真(行の RLS を通す)と、自分のフォルダにあって
-- どの記録も使っていない写真(保存に失敗したときの後始末)。
create policy "osake labels are readable by those who can see the tasting or unused own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'osake-labels'
    and (
      exists (select 1 from osake_tastings t where t.photo_path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not osake_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない。
create policy "osake labels are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'osake-labels'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 消せるのは、自分のフォルダの写真だけ(記録を消す前に写真を消す)。
create policy "osake labels are deletable by author or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'osake-labels'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- 退会のとき、家族の記録を残す
-- ---------------------------------------------------------------------
-- osake_tastings.drink_id と osake_drinks.created_by は、どちらも連鎖して消える。そのまま退会すると、
-- 退会する人のお酒に家族が付けた記録まで消えるので、ほかの人の記録があるお酒は、先に持ち主を移す。
-- 移す先は、記録を付けた人のうち、いま同じ家族にいる人を優先し、その中で最も早く記録した人。
-- **家族を抜けるだけのときは移さない**(お酒は本人の手元に残る。docs/SPEC.md §2)。shared も変えない。
-- 呼ぶのは Edge Function delete-account(service_role)だけ。家族の判定に group_members を使うので、
-- グループの所属を消す前に呼ぶ。何度呼んでも同じ結果になる。
create or replace function osake_handover_on_account_delete(p_user uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update osake_drinks d
  set created_by = heir.user_id
  from (
    select distinct on (t.drink_id) t.drink_id, t.created_by as user_id
    from osake_tastings t
    where t.created_by <> p_user
    order by
      t.drink_id,
      exists (
        select 1
        from group_members me
        join group_members them on them.group_id = me.group_id
        where me.user_id = p_user and them.user_id = t.created_by
      ) desc,
      t.created_at,
      t.created_by
  ) heir
  where d.id = heir.drink_id
    and d.created_by = p_user;
$$;

revoke all on function osake_handover_on_account_delete(uuid) from public;
revoke all on function osake_handover_on_account_delete(uuid) from anon, authenticated;
