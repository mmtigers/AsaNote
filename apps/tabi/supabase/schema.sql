-- たびノート固有の表・関数(docs/SPEC.md §8)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノート・ごはんノート・いえノート・お酒ノート・えいがノートと同じ Supabase プロジェクトに適用する。
-- 共通表(groups / group_members / children など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、tabi_ で始まる表・関数・トリガーだけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。
--
-- 利用者の設定(tabi_user_settings)、場所(tabi_places)、行った日の記録(tabi_visits)、
-- 一緒に行った子ども(tabi_visit_children)、写真(tabi_visit_photos)、評価(tabi_ratings)、写真のバケット(tabi-photos)。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定(自分、または同じグループのメンバー)
-- ---------------------------------------------------------------------
create or replace function tabi_can_see_owner(p_owner uuid)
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

revoke all on function tabi_can_see_owner(uuid) from public;
revoke all on function tabi_can_see_owner(uuid) from anon;
grant execute on function tabi_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function tabi_touch_updated_at()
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
create table if not exists tabi_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table tabi_user_settings enable row level security;

drop policy if exists "tabi_user_settings are readable by self or group members" on tabi_user_settings;
drop policy if exists "tabi_user_settings are insertable by self" on tabi_user_settings;
drop policy if exists "tabi_user_settings are updatable by self" on tabi_user_settings;
drop policy if exists "tabi_user_settings are deletable by self" on tabi_user_settings;

create policy "tabi_user_settings are readable by self or group members"
  on tabi_user_settings for select to authenticated
  using (tabi_can_see_owner(user_id));

create policy "tabi_user_settings are insertable by self"
  on tabi_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "tabi_user_settings are updatable by self"
  on tabi_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "tabi_user_settings are deletable by self"
  on tabi_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on tabi_user_settings from anon, authenticated;
grant update (display_name) on tabi_user_settings to authenticated;

drop trigger if exists tabi_user_settings_touch_updated_at on tabi_user_settings;
create trigger tabi_user_settings_touch_updated_at
  before update on tabi_user_settings
  for each row execute function tabi_touch_updated_at();

-- ---------------------------------------------------------------------
-- 場所(docs/SPEC.md §4・§8)
-- ---------------------------------------------------------------------
-- 見えるのは「登録した本人」か、「家族にも見せる(shared)にして、同じ家族グループにいる人」。
-- 行きたい場所(wanted)は、いつも shared(家族みんなの「行きたい」)。
-- 都道府県(pref)は日本(country = 'JP')のときだけ。海外は country(ISO 3166-1 の2文字)だけで持つ。
create table if not exists tabi_places (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  country text not null default 'JP' check (country ~ '^[A-Z]{2}$'),
  pref text check (pref is null or pref ~ '^(0[1-9]|[1-3][0-9]|4[0-7])$'),
  city text check (city is null or char_length(city) between 1 and 40),
  -- 全国地方公共団体コード(5桁)。任意。
  city_code text check (city_code is null or city_code ~ '^[0-9]{5}$'),
  -- Google の場所の ID(任意)。同じ場所かどうかの判定に使う。
  g_place_id text check (g_place_id is null or char_length(g_place_id) <= 200),
  wanted boolean not null default false,
  want_note text check (want_note is null or char_length(want_note) <= 200),
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tabi_places_pref_only_japan check (pref is null or country = 'JP'),
  constraint tabi_places_wanted_is_shared check (not wanted or shared)
);

create index if not exists idx_tabi_places_owner on tabi_places(created_by, created_at desc);
create index if not exists idx_tabi_places_shared on tabi_places(created_by) where shared;
create index if not exists idx_tabi_places_g_place on tabi_places(g_place_id) where g_place_id is not null;

alter table tabi_places enable row level security;

-- 記録・写真・評価・Storage の写真が「親の場所が見えるか」を調べるための関数。
-- 行の RLS を通さず(security definer)、見える条件をここ1か所に集める。
create or replace function tabi_can_see_place(p_place uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from tabi_places p
      where p.id = p_place
        and (p.created_by = auth.uid() or (p.shared and tabi_can_see_owner(p.created_by)))
    );
$$;

revoke all on function tabi_can_see_place(uuid) from public;
revoke all on function tabi_can_see_place(uuid) from anon;
grant execute on function tabi_can_see_place(uuid) to authenticated;

drop policy if exists "tabi_places are readable by owner or shared group members" on tabi_places;
drop policy if exists "tabi_places are insertable by self" on tabi_places;
drop policy if exists "tabi_places are updatable by owner" on tabi_places;
drop policy if exists "tabi_places are deletable by owner" on tabi_places;

create policy "tabi_places are readable by owner or shared group members"
  on tabi_places for select to authenticated
  using (created_by = auth.uid() or (shared and tabi_can_see_owner(created_by)));

create policy "tabi_places are insertable by self"
  on tabi_places for insert to authenticated
  with check (created_by = auth.uid());

-- 直す・共有を切り替える・消すのは、登録した本人だけ(共有されても家族は直せない)。
-- 「行きたい → 行った」だけは、家族の誰でも tabi_mark_visited() でできる。
create policy "tabi_places are updatable by owner"
  on tabi_places for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "tabi_places are deletable by owner"
  on tabi_places for delete to authenticated
  using (created_by = auth.uid());

-- 画面から直せる列だけ。created_by・created_at などは書き換えさせない。
revoke update on tabi_places from anon, authenticated;
grant update (name, country, pref, city, city_code, g_place_id, wanted, want_note, shared)
  on tabi_places to authenticated;

drop trigger if exists tabi_places_touch_updated_at on tabi_places;
create trigger tabi_places_touch_updated_at
  before update on tabi_places
  for each row execute function tabi_touch_updated_at();

-- ---------------------------------------------------------------------
-- 行った日の記録(1回行くごとに1つ)
-- ---------------------------------------------------------------------
-- 共有された場所には、家族それぞれが自分の記録を足す。
-- 直す・消すのは、その記録を付けた本人だけ。場所が消えたら、記録も一緒に消える。
create table if not exists tabi_visits (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references tabi_places(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  visited_on date not null default current_date,
  -- だれと: family(家族みんな)・couple(夫婦で)・self(ひとりで)
  with_whom text[] not null default '{}' check (with_whom <@ array['family', 'couple', 'self']::text[]),
  memo text check (memo is null or char_length(memo) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_tabi_visits_place on tabi_visits(place_id, visited_on desc);
create index if not exists idx_tabi_visits_owner on tabi_visits(created_by, visited_on desc);

alter table tabi_visits enable row level security;

create or replace function tabi_can_see_visit(p_visit uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1 from tabi_visits v
      where v.id = p_visit and tabi_can_see_place(v.place_id)
    );
$$;

revoke all on function tabi_can_see_visit(uuid) from public;
revoke all on function tabi_can_see_visit(uuid) from anon;
grant execute on function tabi_can_see_visit(uuid) to authenticated;

-- 記録を付けた本人か。写真・子どもの追加と削除の判定に使う。
create or replace function tabi_owns_visit(p_visit uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (select 1 from tabi_visits v where v.id = p_visit and v.created_by = auth.uid());
$$;

revoke all on function tabi_owns_visit(uuid) from public;
revoke all on function tabi_owns_visit(uuid) from anon;
grant execute on function tabi_owns_visit(uuid) to authenticated;

drop policy if exists "tabi_visits are readable when the place is visible" on tabi_visits;
drop policy if exists "tabi_visits are insertable by self on a visible place" on tabi_visits;
drop policy if exists "tabi_visits are updatable by author" on tabi_visits;
drop policy if exists "tabi_visits are deletable by author" on tabi_visits;

create policy "tabi_visits are readable when the place is visible"
  on tabi_visits for select to authenticated
  using (tabi_can_see_place(place_id));

create policy "tabi_visits are insertable by self on a visible place"
  on tabi_visits for insert to authenticated
  with check (created_by = auth.uid() and tabi_can_see_place(place_id));

create policy "tabi_visits are updatable by author"
  on tabi_visits for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "tabi_visits are deletable by author"
  on tabi_visits for delete to authenticated
  using (created_by = auth.uid());

-- place_id・created_by・created_at は書き換えさせない(別の場所へ付け替えない)。
revoke update on tabi_visits from anon, authenticated;
grant update (visited_on, with_whom, memo) on tabi_visits to authenticated;

-- ---------------------------------------------------------------------
-- 一緒に行った子ども(共通の children を使う)
-- ---------------------------------------------------------------------
create table if not exists tabi_visit_children (
  visit_id uuid not null references tabi_visits(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  primary key (visit_id, child_id)
);

create index if not exists idx_tabi_visit_children_child on tabi_visit_children(child_id);

alter table tabi_visit_children enable row level security;

drop policy if exists "tabi_visit_children are readable when the visit is visible" on tabi_visit_children;
drop policy if exists "tabi_visit_children are insertable by the visit author" on tabi_visit_children;
drop policy if exists "tabi_visit_children are deletable by the visit author" on tabi_visit_children;

create policy "tabi_visit_children are readable when the visit is visible"
  on tabi_visit_children for select to authenticated
  using (tabi_can_see_visit(visit_id));

-- 自分が見られる子ども(共通の children の RLS を通る)だけ付けられる。
create policy "tabi_visit_children are insertable by the visit author"
  on tabi_visit_children for insert to authenticated
  with check (
    tabi_owns_visit(visit_id)
    and exists (select 1 from children c where c.id = child_id)
  );

create policy "tabi_visit_children are deletable by the visit author"
  on tabi_visit_children for delete to authenticated
  using (tabi_owns_visit(visit_id));

-- ---------------------------------------------------------------------
-- 写真(実体は Storage のバケット tabi-photos)
-- ---------------------------------------------------------------------
-- パスは `<記録した人の id>/<場所の id>/<記録の id>/<写真の id>.jpg`。
create table if not exists tabi_visit_photos (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references tabi_visits(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  path text not null check (char_length(path) <= 200),
  position smallint not null default 0 check (position between 0 and 20),
  created_at timestamptz not null default now(),
  constraint tabi_visit_photos_path_shape check (
    split_part(path, '/', 1) = created_by::text
    and split_part(path, '/', 3) = visit_id::text
    and split_part(path, '/', 4) = id::text || '.jpg'
    and split_part(path, '/', 5) = ''
  )
);

create index if not exists idx_tabi_visit_photos_visit on tabi_visit_photos(visit_id, position);
create unique index if not exists idx_tabi_visit_photos_path on tabi_visit_photos(path);

alter table tabi_visit_photos enable row level security;

drop policy if exists "tabi_visit_photos are readable when the visit is visible" on tabi_visit_photos;
drop policy if exists "tabi_visit_photos are insertable by the visit author" on tabi_visit_photos;
drop policy if exists "tabi_visit_photos are updatable by author" on tabi_visit_photos;
drop policy if exists "tabi_visit_photos are deletable by author" on tabi_visit_photos;

create policy "tabi_visit_photos are readable when the visit is visible"
  on tabi_visit_photos for select to authenticated
  using (tabi_can_see_visit(visit_id));

create policy "tabi_visit_photos are insertable by the visit author"
  on tabi_visit_photos for insert to authenticated
  with check (created_by = auth.uid() and tabi_owns_visit(visit_id));

create policy "tabi_visit_photos are updatable by author"
  on tabi_visit_photos for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "tabi_visit_photos are deletable by author"
  on tabi_visit_photos for delete to authenticated
  using (created_by = auth.uid());

-- 並び順だけ直せる。
revoke update on tabi_visit_photos from anon, authenticated;
grant update (position) on tabi_visit_photos to authenticated;

-- ---------------------------------------------------------------------
-- 評価(人ごと)
-- ---------------------------------------------------------------------
-- 1 また行きたい / 2 ふつう / 3 もういい。記録した本人の評価も、ここに入れる。
-- 付ける・直す・消すのは自分の分だけ。共有をやめても行は消さない(場所が見えなくなるだけ)。
create table if not exists tabi_ratings (
  visit_id uuid not null references tabi_visits(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  rating smallint not null check (rating between 1 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (visit_id, user_id)
);

create index if not exists idx_tabi_ratings_user on tabi_ratings(user_id);

alter table tabi_ratings enable row level security;

drop policy if exists "tabi_ratings are readable when the visit is visible" on tabi_ratings;
drop policy if exists "tabi_ratings are insertable by self on a visible visit" on tabi_ratings;
drop policy if exists "tabi_ratings are updatable by self" on tabi_ratings;
drop policy if exists "tabi_ratings are deletable by self" on tabi_ratings;

create policy "tabi_ratings are readable when the visit is visible"
  on tabi_ratings for select to authenticated
  using (tabi_can_see_visit(visit_id));

create policy "tabi_ratings are insertable by self on a visible visit"
  on tabi_ratings for insert to authenticated
  with check (user_id = auth.uid() and tabi_can_see_visit(visit_id));

create policy "tabi_ratings are updatable by self"
  on tabi_ratings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "tabi_ratings are deletable by self"
  on tabi_ratings for delete to authenticated
  using (user_id = auth.uid());

revoke update on tabi_ratings from anon, authenticated;
grant update (rating) on tabi_ratings to authenticated;

drop trigger if exists tabi_ratings_touch_updated_at on tabi_ratings;
create trigger tabi_ratings_touch_updated_at
  before update on tabi_ratings
  for each row execute function tabi_touch_updated_at();

-- ---------------------------------------------------------------------
-- 行きたい → 行った(1つの関数にまとめる。docs/SPEC.md §8)
-- ---------------------------------------------------------------------
-- 場所を直せるのは登録した本人だけだが、この操作は家族の誰でもできる(SPEC §2)。
-- 場所の wanted を偽にして、呼んだ人の記録を1件足す(任意で子ども・評価も)。
-- 場所の shared は変えない(家族に見えたまま)。記録の id を返す。
create or replace function tabi_mark_visited(
  p_place uuid,
  p_visited_on date default current_date,
  p_with_whom text[] default '{}',
  p_memo text default null,
  p_child_ids uuid[] default '{}',
  p_rating smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visit uuid;
begin
  if auth.uid() is null then
    raise exception 'tabi_mark_visited: not signed in';
  end if;
  if not tabi_can_see_place(p_place) then
    raise exception 'tabi_mark_visited: place not visible';
  end if;

  update tabi_places set wanted = false, want_note = null
  where id = p_place and wanted;

  insert into tabi_visits (place_id, created_by, visited_on, with_whom, memo)
  values (p_place, auth.uid(), coalesce(p_visited_on, current_date), coalesce(p_with_whom, '{}'), p_memo)
  returning id into v_visit;

  -- 子どもは、自分が見られる(同じ家族の)子だけ。
  insert into tabi_visit_children (visit_id, child_id)
  select v_visit, c.id
  from children c
  where c.id = any(coalesce(p_child_ids, '{}'))
    and tabi_can_see_owner(c.created_by);

  if p_rating is not null then
    insert into tabi_ratings (visit_id, user_id, rating) values (v_visit, auth.uid(), p_rating);
  end if;

  return v_visit;
end;
$$;

revoke all on function tabi_mark_visited(uuid, date, text[], text, uuid[], smallint) from public;
revoke all on function tabi_mark_visited(uuid, date, text[], text, uuid[], smallint) from anon;
grant execute on function tabi_mark_visited(uuid, date, text[], text, uuid[], smallint) to authenticated;

-- ---------------------------------------------------------------------
-- 写真の実体(Storage。非公開のバケット。SPEC §8)
-- ---------------------------------------------------------------------
-- 端末は、写真を先に送ってから行を作る(行があるのに写真が無い、を作らない)。
-- 消すときは、行を先に消し、消せたら自分のフォルダの写真の実体を消す(#492)。家族が付けた写真と、連鎖で消えた行の写真は、
-- 下のトリガーで「消す予定」に入れ、Edge Function(cleanup-storage)が後で消す。
insert into storage.buckets (id, name, public)
values ('tabi-photos', 'tabi-photos', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists tabi_visit_photos_storage_cleanup on tabi_visit_photos;
create trigger tabi_visit_photos_storage_cleanup
  after update of path or delete on tabi_visit_photos
  for each row execute function storage_cleanup_enqueue('tabi-photos', 'path');

create or replace function tabi_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from tabi_visit_photos where path = p_name);
$$;

revoke all on function tabi_storage_path_in_use(text) from public;
revoke all on function tabi_storage_path_in_use(text) from anon;
grant execute on function tabi_storage_path_in_use(text) to authenticated;

drop policy if exists "tabi photos are readable by those who can see the visit or unused own" on storage.objects;
drop policy if exists "tabi photos are uploadable into own folder" on storage.objects;
drop policy if exists "tabi photos are deletable by author or unused own" on storage.objects;

-- 見られるのは、見られる記録が使っている写真(行の RLS を通す)と、自分のフォルダにあって
-- どの記録も使っていない写真(保存に失敗したときの後始末)。
create policy "tabi photos are readable by those who can see the visit or unused own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'tabi-photos'
    and (
      exists (select 1 from tabi_visit_photos p where p.path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not tabi_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない。
create policy "tabi photos are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tabi-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 消せるのは、自分のフォルダの写真だけ(記録を消す前に写真を消す)。
create policy "tabi photos are deletable by author or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'tabi-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- 場所の検索(地図サービス)の回数の上限(docs/SPEC.md §9.3)
-- ---------------------------------------------------------------------
-- サーバーの実体が複数あっても同じ数を数えるため、回数は DB で数える(1人1分60回)。
-- 1人1行(区切りの始まりと、その中の回数)。表は端末からは読めず・書けず(RLS あり・ポリシーなし・権限なし)、
-- 下の関数だけが触れる。退会すると行も消える。
create table if not exists tabi_places_api_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  hits integer not null default 0 check (hits >= 0)
);

alter table tabi_places_api_quota enable row level security;

revoke all on tabi_places_api_quota from anon, authenticated;

-- 呼んだ人(auth.uid())の回数を1つ増やし、上限の内なら真を返す。数えるのは呼んだ本人の分だけ
-- (ほかの人の数には触れない)。上限や区切りの長さは引数で受けない(呼ぶ側に変えさせない)。
-- 1分たつと区切りを始め直す。上限を超えたあとは、数を上限+1で止める。
create or replace function tabi_take_places_api_quota()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hits integer;
begin
  if v_uid is null then
    return false;
  end if;

  insert into tabi_places_api_quota as q (user_id, window_started_at, hits)
  values (v_uid, now(), 1)
  on conflict (user_id) do update
    set window_started_at = case
          when q.window_started_at <= now() - interval '60 seconds' then now()
          else q.window_started_at
        end,
        hits = case
          when q.window_started_at <= now() - interval '60 seconds' then 1
          else least(q.hits + 1, 61)
        end
  returning hits into v_hits;

  return v_hits <= 60;
end;
$$;

revoke all on function tabi_take_places_api_quota() from public;
revoke all on function tabi_take_places_api_quota() from anon;
grant execute on function tabi_take_places_api_quota() to authenticated;

-- ---------------------------------------------------------------------
-- 退会のとき、家族の記録を残す
-- ---------------------------------------------------------------------
-- tabi_visits.place_id と tabi_places.created_by は、どちらも連鎖して消える。そのまま退会すると、
-- 退会する人の場所に家族が付けた記録・写真・評価まで消えるので、ほかの人の記録がある場所は、先に持ち主を移す。
-- 移す先は、記録を付けた人のうち、いま同じ家族にいる人を優先し、その中で最も早く記録した人。
-- **家族を抜けるだけのときは移さない**(場所は本人の手元に残る。docs/SPEC.md §2)。shared も変えない。
-- 呼ぶのは Edge Function delete-account(service_role)だけ。家族の判定に group_members を使うので、
-- グループの所属を消す前に呼ぶ。何度呼んでも同じ結果になる。
create or replace function tabi_handover_on_account_delete(p_user uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update tabi_places p
  set created_by = heir.user_id
  from (
    select distinct on (v.place_id) v.place_id, v.created_by as user_id
    from tabi_visits v
    where v.created_by <> p_user
    order by
      v.place_id,
      exists (
        select 1
        from group_members me
        join group_members them on them.group_id = me.group_id
        where me.user_id = p_user and them.user_id = v.created_by
      ) desc,
      v.created_at,
      v.created_by
  ) heir
  where p.id = heir.place_id
    and p.created_by = p_user;
$$;

revoke all on function tabi_handover_on_account_delete(uuid) from public;
revoke all on function tabi_handover_on_account_delete(uuid) from anon, authenticated;
