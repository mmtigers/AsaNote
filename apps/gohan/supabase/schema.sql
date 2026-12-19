-- ごはんノート固有の表・関数・Storage(docs/SPEC.md §4・§6)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノートと同じ Supabase プロジェクトに適用する(SPEC G5)。
-- 共通表(groups / group_members / children など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、gohan_ で始まる表・関数・トリガーと、写真のバケット(gohan-photos)だけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する。例外は、group_members の上のトリガー
-- gohan_transfer_recipes_on_group_leave 1つだけ)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。列の削除・リネームはこの仕組みでは届かない。
--
-- 見られる範囲の考え方(ゆめノートと同じ): レシピは「作った人本人と、作った人と同じグループのメンバー」が見られ、直せる。
-- 判定は gohan_can_see_owner() の1か所に集める。版・記録・スクショは、親のレシピが見えるかどうかで決める
-- (ポリシーの中の gohan_recipes への問い合わせには、問い合わせた人の RLS がかかる)。
-- はじめの20品(SPEC §4.1)は画面に組み込みで、書き込むとき(記録・直す・隠す)に初めて行を作る。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定
-- ---------------------------------------------------------------------
create or replace function gohan_can_see_owner(p_owner uuid)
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

revoke all on function gohan_can_see_owner(uuid) from public;

revoke all on function gohan_can_see_owner(uuid) from anon;
grant execute on function gohan_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function gohan_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 記録の評価・反応(jsonb の { id: 値 })が正しい形か。キーは uuid、値は決まった言葉だけ。
create or replace function gohan_valid_marks(p_marks jsonb, p_allowed text[])
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(p_marks) = 'object'
    and (select count(*) from jsonb_object_keys(p_marks)) <= 20
    and not exists (
      select 1
      from jsonb_each(p_marks) e
      where e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or jsonb_typeof(e.value) <> 'string'
        or not ((e.value #>> '{}') = any (p_allowed))
    );
$$;

-- 版の「変えた点」(jsonb の配列 [{ item, from?, to }])が正しい形か。
create or replace function gohan_valid_edits(p_edits jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(p_edits) = 'array'
    and jsonb_array_length(p_edits) <= 20
    and not exists (
      select 1
      from jsonb_array_elements(p_edits) e
      where jsonb_typeof(e) <> 'object'
        or jsonb_typeof(e -> 'to') is distinct from 'string'
        or char_length(e ->> 'to') not between 1 and 100
        or (e ? 'item' and (jsonb_typeof(e -> 'item') <> 'string' or char_length(e ->> 'item') > 30))
        or (e ? 'from' and (jsonb_typeof(e -> 'from') <> 'string' or char_length(e ->> 'from') > 100))
    );
$$;

-- ---------------------------------------------------------------------
-- 利用者ごとの設定(呼び名。SPEC §2)
-- ---------------------------------------------------------------------
create table if not exists gohan_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  -- 記録表の行と「家族のひとこと」に出す呼び名。無いときは画面で「あなた」「家族」と出す。
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table gohan_user_settings enable row level security;

drop policy if exists "gohan_user_settings are readable by self or group members" on gohan_user_settings;
drop policy if exists "gohan_user_settings are insertable by self" on gohan_user_settings;
drop policy if exists "gohan_user_settings are updatable by self" on gohan_user_settings;
drop policy if exists "gohan_user_settings are deletable by self" on gohan_user_settings;

create policy "gohan_user_settings are readable by self or group members"
  on gohan_user_settings for select to authenticated
  using (gohan_can_see_owner(user_id));

create policy "gohan_user_settings are insertable by self"
  on gohan_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "gohan_user_settings are updatable by self"
  on gohan_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "gohan_user_settings are deletable by self"
  on gohan_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on gohan_user_settings from anon, authenticated;
grant update (display_name) on gohan_user_settings to authenticated;

drop trigger if exists gohan_user_settings_touch_updated_at on gohan_user_settings;
create trigger gohan_user_settings_touch_updated_at
  before update on gohan_user_settings
  for each row execute function gohan_touch_updated_at();

-- ---------------------------------------------------------------------
-- レシピ(SPEC §4)
-- ---------------------------------------------------------------------
create table if not exists gohan_recipes (
  -- 端末で決めて送る(再試行しても同じ行になり、二重に足されない)。
  id uuid primary key default gen_random_uuid(),
  -- 作った人。見られる範囲はこの人で決まる。ひとりで使っていた人が退会すると、レシピも連鎖して消える。
  -- 家族がいれば、家族を抜けるとき(退会を含む)に残るメンバーへ移る(下のトリガー)。
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  -- はじめの20品のどれから作った行か(SPEC §4.1)。自分で足したレシピは null。
  builtin_key text check (builtin_key is null or builtin_key ~ '^[a-z0-9-]{1,40}$'),
  -- 図鑑の番号。はじめの20品は 1〜20、自分で足したレシピは 21 から(消しても詰めない)。
  no integer not null check (no between 1 and 99999),
  name text not null check (char_length(name) between 1 and 50 and name ~ '[^[:space:]]'),
  category text not null default 'main' check (category in ('main', 'side', 'soup', 'staple', 'sweets')),
  -- 材料と作り方(自由に書く)。
  body text not null default '' check (char_length(body) <= 5000),
  -- https:// か http:// で始まる URL だけ(javascript: などを置かせない)。
  url text check (url is null or (char_length(url) <= 2000 and url ~* '^https?://[^[:space:]]+$')),
  -- 本の名前とページなど。
  source text not null default '' check (char_length(source) <= 200),
  -- 定番の版の番号(gohan_versions.n)。
  best_version integer not null default 1 check (best_version between 1 and 1000),
  next_note text not null default '' check (char_length(next_note) <= 100),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gohan_recipes_created_by on gohan_recipes(created_by);
-- 同じ人が、はじめの20品の同じ料理を二重に作らないように(家族の中で重なることは許す。SPEC §4.1)。
create unique index if not exists uq_gohan_recipes_builtin on gohan_recipes(created_by, builtin_key) where builtin_key is not null;

alter table gohan_recipes enable row level security;

drop policy if exists "gohan_recipes are readable by owner or group members" on gohan_recipes;
drop policy if exists "gohan_recipes are insertable by self" on gohan_recipes;
drop policy if exists "gohan_recipes are updatable by owner or group members" on gohan_recipes;
drop policy if exists "gohan_recipes are deletable by owner or group members" on gohan_recipes;

create policy "gohan_recipes are readable by owner or group members"
  on gohan_recipes for select to authenticated
  using (gohan_can_see_owner(created_by));

create policy "gohan_recipes are insertable by self"
  on gohan_recipes for insert to authenticated
  with check (created_by = auth.uid());

create policy "gohan_recipes are updatable by owner or group members"
  on gohan_recipes for update to authenticated
  using (gohan_can_see_owner(created_by))
  with check (gohan_can_see_owner(created_by));

create policy "gohan_recipes are deletable by owner or group members"
  on gohan_recipes for delete to authenticated
  using (gohan_can_see_owner(created_by));

-- 画面から直せる列だけを更新できるようにする(作った人・番号・はじめの料理の印を書き換えさせない)。
revoke update on gohan_recipes from anon, authenticated;
grant update (name, category, body, url, source, best_version, next_note, hidden) on gohan_recipes to authenticated;

drop trigger if exists gohan_recipes_touch_updated_at on gohan_recipes;
create trigger gohan_recipes_touch_updated_at
  before update on gohan_recipes
  for each row execute function gohan_touch_updated_at();

-- ---------------------------------------------------------------------
-- 版(SPEC §4)。作り方を変えるたびに1つ。どの版から変えたか(base)を持つ
-- ---------------------------------------------------------------------
create table if not exists gohan_versions (
  recipe_id uuid not null references gohan_recipes(id) on delete cascade,
  n integer not null check (n between 1 and 1000),
  -- 元の版。v1 は null、それ以外は自分より前の番号。
  base integer,
  change text not null default '' check (char_length(change) <= 500),
  edits jsonb not null default '[]'::jsonb check (gohan_valid_edits(edits)),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (recipe_id, n),
  constraint gohan_versions_base_check check ((n = 1 and base is null) or (n > 1 and base is not null and base between 1 and n - 1))
);

alter table gohan_versions enable row level security;

drop policy if exists "gohan_versions are readable by those who can see the recipe" on gohan_versions;
drop policy if exists "gohan_versions are insertable by those who can see the recipe" on gohan_versions;
drop policy if exists "gohan_versions are deletable by those who can see the recipe" on gohan_versions;

create policy "gohan_versions are readable by those who can see the recipe"
  on gohan_versions for select to authenticated
  using (exists (select 1 from gohan_recipes r where r.id = gohan_versions.recipe_id));

create policy "gohan_versions are insertable by those who can see the recipe"
  on gohan_versions for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from gohan_recipes r where r.id = gohan_versions.recipe_id)
  );

-- 記録を取り消したとき、その記録で作られた版を消す(SPEC §4)。v1 は消さない。
create policy "gohan_versions are deletable by those who can see the recipe"
  on gohan_versions for delete to authenticated
  using (n > 1 and exists (select 1 from gohan_recipes r where r.id = gohan_versions.recipe_id));

-- 版は直さない(足す・消すだけ)。
revoke update on gohan_versions from anon, authenticated;

-- 定番の版が消えたら、その版の元の版を定番に戻す(SPEC §4)。
-- 消した人の RLS に関係なく直せるよう security definer にする(消せた時点で、そのレシピは見えている)。
create or replace function gohan_versions_restore_best()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update gohan_recipes
  set best_version = coalesce(old.base, 1)
  where id = old.recipe_id
    and best_version = old.n;
  return old;
end;
$$;

revoke all on function gohan_versions_restore_best() from public;

revoke all on function gohan_versions_restore_best() from anon, authenticated;

drop trigger if exists gohan_versions_restore_best on gohan_versions;
create trigger gohan_versions_restore_best
  after delete on gohan_versions
  for each row execute function gohan_versions_restore_best();

-- 定番にできるのは、そのレシピにある版だけ。
create or replace function gohan_recipes_check_best()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.best_version is distinct from old.best_version
    and not exists (select 1 from gohan_versions v where v.recipe_id = new.id and v.n = new.best_version) then
    raise exception 'gohan_best_version_missing' using errcode = '23503';
  end if;
  return new;
end;
$$;

drop trigger if exists gohan_recipes_check_best on gohan_recipes;
create trigger gohan_recipes_check_best
  before update of best_version on gohan_recipes
  for each row execute function gohan_recipes_check_best();

-- ---------------------------------------------------------------------
-- 記録(SPEC §4)。作った日・作った版・評価・反応・写真
-- ---------------------------------------------------------------------
create table if not exists gohan_logs (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references gohan_recipes(id) on delete cascade,
  version integer not null,
  made_on date not null,
  -- 大人の評価 { 利用者の id: 'again' | 'ok' | 'meh' }(また作る / まあまあ / いまいち)。
  ratings jsonb not null default '{}'::jsonb check (gohan_valid_marks(ratings, array['again', 'ok', 'meh'])),
  -- 子どもの反応 { 子どもの id: 'all' | 'some' | 'none' }(完食 / 少し残した / 食べなかった)。
  reactions jsonb not null default '{}'::jsonb check (gohan_valid_marks(reactions, array['all', 'some', 'none'])),
  -- 写真(バケット gohan-photos の中のパス)。足した人のフォルダの、レシピの id の下に、記録の id で置く。
  photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  -- 記録した人。退会しても記録は家族に残すので、null にする。
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (recipe_id, version) references gohan_versions(recipe_id, n),
  constraint gohan_logs_photo_owner_check check (
    photo_path is null or created_by is null
    or photo_path = created_by::text || '/' || recipe_id::text || '/' || id::text || '.jpg'
  )
);

create index if not exists idx_gohan_logs_recipe on gohan_logs(recipe_id, made_on);
create index if not exists idx_gohan_logs_version on gohan_logs(recipe_id, version);
create index if not exists idx_gohan_logs_photo_path on gohan_logs(photo_path);

alter table gohan_logs enable row level security;

drop policy if exists "gohan_logs are readable by those who can see the recipe" on gohan_logs;
drop policy if exists "gohan_logs are insertable by those who can see the recipe" on gohan_logs;
drop policy if exists "gohan_logs are deletable by those who can see the recipe" on gohan_logs;

create policy "gohan_logs are readable by those who can see the recipe"
  on gohan_logs for select to authenticated
  using (exists (select 1 from gohan_recipes r where r.id = gohan_logs.recipe_id));

create policy "gohan_logs are insertable by those who can see the recipe"
  on gohan_logs for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from gohan_recipes r where r.id = gohan_logs.recipe_id)
  );

-- 押し間違えた記録は、家族の誰でも取り消せる。
create policy "gohan_logs are deletable by those who can see the recipe"
  on gohan_logs for delete to authenticated
  using (exists (select 1 from gohan_recipes r where r.id = gohan_logs.recipe_id));

-- 記録は直さない(取り消して記録し直す)。
revoke update on gohan_logs from anon, authenticated;

-- ---------------------------------------------------------------------
-- スクショ(SPEC §4・G21)。1品10枚まで
-- ---------------------------------------------------------------------
create table if not exists gohan_shots (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references gohan_recipes(id) on delete cascade,
  -- 足した人。退会してもスクショは家族に残すので、null にする。
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  image_path text not null,
  width integer not null check (width between 1 and 4000),
  height integer not null check (height between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint gohan_shots_owner_check check (
    created_by is null or image_path = created_by::text || '/' || recipe_id::text || '/' || id::text || '.jpg'
  )
);

create index if not exists idx_gohan_shots_recipe on gohan_shots(recipe_id, created_at);
create index if not exists idx_gohan_shots_image_path on gohan_shots(image_path);

alter table gohan_shots enable row level security;

drop policy if exists "gohan_shots are readable by those who can see the recipe" on gohan_shots;
drop policy if exists "gohan_shots are insertable by those who can see the recipe" on gohan_shots;
drop policy if exists "gohan_shots are deletable by those who can see the recipe" on gohan_shots;

create policy "gohan_shots are readable by those who can see the recipe"
  on gohan_shots for select to authenticated
  using (exists (select 1 from gohan_recipes r where r.id = gohan_shots.recipe_id));

create policy "gohan_shots are insertable by those who can see the recipe"
  on gohan_shots for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from gohan_recipes r where r.id = gohan_shots.recipe_id)
  );

create policy "gohan_shots are deletable by those who can see the recipe"
  on gohan_shots for delete to authenticated
  using (exists (select 1 from gohan_recipes r where r.id = gohan_shots.recipe_id));

revoke update on gohan_shots from anon, authenticated;

-- スクショの数の上限(画面でも止めるが、DB でも止める)。同時に足しても超えないよう、レシピの行をロックしてから数える。
create or replace function gohan_limit_shots()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform 1 from gohan_recipes where id = new.recipe_id for no key update;
  select count(*) into v_count from gohan_shots where recipe_id = new.recipe_id;
  if v_count >= 10 then
    raise exception 'gohan_shot_limit'
      using hint = 'スクショは1品10枚までです。';
  end if;
  return new;
end;
$$;

revoke all on function gohan_limit_shots() from public;

revoke all on function gohan_limit_shots() from anon, authenticated;

drop trigger if exists gohan_shots_limit on gohan_shots;
create trigger gohan_shots_limit
  before insert on gohan_shots
  for each row execute function gohan_limit_shots();

-- ---------------------------------------------------------------------
-- 家族を抜けたとき、抜ける人が作ったレシピを残るメンバーへ移す(ゆめノートと同じ考え方)
-- ---------------------------------------------------------------------
-- 移す先は、同じグループに残るメンバーのうち最も早く参加した人。残る人がいなければ何もしない。
-- 版・記録・スクショは、レシピに付いたまま動かない。
create or replace function gohan_transfer_recipes_on_group_leave()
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

  -- 移す先が、同じはじめの料理の行をすでに持っていれば、重ならないよう印だけ外す(料理と記録は残る)。
  update gohan_recipes r
  set builtin_key = null
  where r.created_by = old.user_id
    and r.builtin_key is not null
    and exists (
      select 1 from gohan_recipes o
      where o.created_by = v_new_owner and o.builtin_key = r.builtin_key
    );

  update gohan_recipes
  set created_by = v_new_owner
  where created_by = old.user_id;

  return old;
end;
$$;

revoke all on function gohan_transfer_recipes_on_group_leave() from public;

revoke all on function gohan_transfer_recipes_on_group_leave() from anon, authenticated;

drop trigger if exists gohan_transfer_recipes_on_group_leave on group_members;
create trigger gohan_transfer_recipes_on_group_leave
  before delete on group_members
  for each row execute function gohan_transfer_recipes_on_group_leave();

-- ---------------------------------------------------------------------
-- 写真・スクショの実体(Storage。非公開のバケット。SPEC G21)
-- ---------------------------------------------------------------------
-- 置き場所は `<足した人の id>/<レシピの id>/<スクショまたは記録の id>.jpg`。
-- 端末は、写真を先に送ってから行を作る(行があるのに写真が無い、を作らない)。
-- 消すときは、写真の実体を先に消してから行を消す(レシピの削除も同じ)。
insert into storage.buckets (id, name, public)
values ('gohan-photos', 'gohan-photos', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists gohan_shots_storage_cleanup on gohan_shots;
create trigger gohan_shots_storage_cleanup
  after update of image_path or delete on gohan_shots
  for each row execute function storage_cleanup_enqueue('gohan-photos', 'image_path');
drop trigger if exists gohan_logs_storage_cleanup on gohan_logs;
create trigger gohan_logs_storage_cleanup
  after update of photo_path or delete on gohan_logs
  for each row execute function storage_cleanup_enqueue('gohan-photos', 'photo_path');

create or replace function gohan_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from gohan_shots where image_path = p_name)
    or exists (select 1 from gohan_logs where photo_path = p_name);
$$;

revoke all on function gohan_storage_path_in_use(text) from public;

revoke all on function gohan_storage_path_in_use(text) from anon;
grant execute on function gohan_storage_path_in_use(text) to authenticated;

drop policy if exists "gohan photos are readable by those who can see the recipe or unused own" on storage.objects;
drop policy if exists "gohan photos are uploadable into own folder" on storage.objects;
drop policy if exists "gohan photos are deletable by those who can see the recipe or unused own" on storage.objects;

-- 見られるのは、見られるレシピのスクショ・記録が使っている写真(行の RLS を通す)と、自分のフォルダにあって
-- どの行も使っていない写真(保存に失敗したときの後始末)。
create policy "gohan photos are readable by those who can see the recipe or unused own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'gohan-photos'
    and (
      exists (select 1 from gohan_shots s where s.image_path = storage.objects.name)
      or exists (select 1 from gohan_logs l where l.photo_path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not gohan_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない。
create policy "gohan photos are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gohan-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "gohan photos are deletable by those who can see the recipe or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'gohan-photos'
    and (
      exists (select 1 from gohan_shots s where s.image_path = storage.objects.name)
      or exists (select 1 from gohan_logs l where l.photo_path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not gohan_storage_path_in_use(name)
      )
    )
  );
