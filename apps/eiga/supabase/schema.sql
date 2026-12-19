-- えいがノート固有の表・関数(docs/SPEC.md §8)。
--
-- **共有モード**: あさノート・よるノート・かざるノート・ゆめノート・ごはんノート・いえノートと同じ Supabase プロジェクトに適用する。
-- 共通表(groups / group_members など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、eiga_ で始まる表・関数・トリガーだけに触れる
-- (scripts/db/check-schema-safety.mjs が検査する)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。
--
-- 利用者の設定・映画・子どもへのオススメ・ランキング・観た記録(docs/SPEC.md §8)。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定(自分、または同じグループのメンバー)
-- ---------------------------------------------------------------------
create or replace function eiga_can_see_owner(p_owner uuid)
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

revoke all on function eiga_can_see_owner(uuid) from public;
revoke all on function eiga_can_see_owner(uuid) from anon;
grant execute on function eiga_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function eiga_touch_updated_at()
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
create table if not exists eiga_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table eiga_user_settings enable row level security;

drop policy if exists "eiga_user_settings are readable by self or group members" on eiga_user_settings;
drop policy if exists "eiga_user_settings are insertable by self" on eiga_user_settings;
drop policy if exists "eiga_user_settings are updatable by self" on eiga_user_settings;
drop policy if exists "eiga_user_settings are deletable by self" on eiga_user_settings;

create policy "eiga_user_settings are readable by self or group members"
  on eiga_user_settings for select to authenticated
  using (eiga_can_see_owner(user_id));

create policy "eiga_user_settings are insertable by self"
  on eiga_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "eiga_user_settings are updatable by self"
  on eiga_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "eiga_user_settings are deletable by self"
  on eiga_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on eiga_user_settings from anon, authenticated;
grant update (display_name) on eiga_user_settings to authenticated;

drop trigger if exists eiga_user_settings_touch_updated_at on eiga_user_settings;
create trigger eiga_user_settings_touch_updated_at
  before update on eiga_user_settings
  for each row execute function eiga_touch_updated_at();

-- ---------------------------------------------------------------------
-- 映画(docs/SPEC.md §4・§8)
-- 見えるのは「自分が登録した映画」または「家族に見える映画(家族にオススメ、または子どもへのオススメが1つ以上)で、
-- 登録した人が同じ家族グループの映画」。直す・消すのは登録した本人だけ。
-- ---------------------------------------------------------------------
create table if not exists eiga_movies (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 100),
  -- §3 の9つから、いくつでも(自由入力にしない)。
  genres text[] not null default '{}'
    check (genres <@ array['アクション','コメディ','ドラマ','恋愛','SF・ファンタジー','ミステリー・サスペンス','ホラー','アニメ','ドキュメンタリー']::text[]),
  release_on date,
  recommend_family boolean not null default false,
  memo text not null default '' check (char_length(memo) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_eiga_movies_created_by on eiga_movies(created_by);

-- 子どもへのオススメと「いつ観るのがいい?」(any・elem・jhs・hs・univ・adult)。
create table if not exists eiga_kid_recommends (
  movie_id uuid not null references eiga_movies(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  stage text not null default 'any' check (stage in ('any', 'elem', 'jhs', 'hs', 'univ', 'adult')),
  primary key (movie_id, child_id)
);

create index if not exists idx_eiga_kid_recommends_child on eiga_kid_recommends(child_id);

-- 見える映画の判定を1か所に集める(RLS の再帰を避けるため security definer)。
create or replace function eiga_can_see_movie(p_movie uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from eiga_movies m
      where m.id = p_movie
        and (
          m.created_by = auth.uid()
          or (
            eiga_can_see_owner(m.created_by)
            and (
              m.recommend_family
              or exists (select 1 from eiga_kid_recommends k where k.movie_id = m.id)
            )
          )
        )
    );
$$;

revoke all on function eiga_can_see_movie(uuid) from public;
revoke all on function eiga_can_see_movie(uuid) from anon;
grant execute on function eiga_can_see_movie(uuid) to authenticated;

-- 自分が登録した映画か(本人だけが直す・消す・オススメを切り替える)。
create or replace function eiga_is_movie_owner(p_movie uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (select 1 from eiga_movies m where m.id = p_movie and m.created_by = auth.uid());
$$;

revoke all on function eiga_is_movie_owner(uuid) from public;
revoke all on function eiga_is_movie_owner(uuid) from anon;
grant execute on function eiga_is_movie_owner(uuid) to authenticated;

alter table eiga_movies enable row level security;

drop policy if exists "eiga_movies are readable by those who can see them" on eiga_movies;
drop policy if exists "eiga_movies are insertable by self" on eiga_movies;
drop policy if exists "eiga_movies are updatable by owner" on eiga_movies;
drop policy if exists "eiga_movies are deletable by owner" on eiga_movies;

-- 自分の映画は直接、家族の映画は eiga_can_see_movie() で判定(同じ判定を1か所にする)。
create policy "eiga_movies are readable by those who can see them"
  on eiga_movies for select to authenticated
  using (created_by = auth.uid() or eiga_can_see_movie(id));

create policy "eiga_movies are insertable by self"
  on eiga_movies for insert to authenticated
  with check (created_by = auth.uid());

create policy "eiga_movies are updatable by owner"
  on eiga_movies for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "eiga_movies are deletable by owner"
  on eiga_movies for delete to authenticated
  using (created_by = auth.uid());

-- 画面から直せる列だけ(created_by・created_at・id は書き換えさせない)。
revoke update on eiga_movies from anon, authenticated;
grant update (title, genres, release_on, recommend_family, memo) on eiga_movies to authenticated;

drop trigger if exists eiga_movies_touch_updated_at on eiga_movies;
create trigger eiga_movies_touch_updated_at
  before update on eiga_movies
  for each row execute function eiga_touch_updated_at();

alter table eiga_kid_recommends enable row level security;

drop policy if exists "eiga_kid_recommends are readable by those who can see the movie" on eiga_kid_recommends;
drop policy if exists "eiga_kid_recommends are insertable by movie owner" on eiga_kid_recommends;
drop policy if exists "eiga_kid_recommends are updatable by movie owner" on eiga_kid_recommends;
drop policy if exists "eiga_kid_recommends are deletable by movie owner" on eiga_kid_recommends;

create policy "eiga_kid_recommends are readable by those who can see the movie"
  on eiga_kid_recommends for select to authenticated
  using (eiga_can_see_movie(movie_id));

-- 映画の持ち主だけが、自分が見られる子ども(共通の children)についてオススメを付ける。
create policy "eiga_kid_recommends are insertable by movie owner"
  on eiga_kid_recommends for insert to authenticated
  with check (
    eiga_is_movie_owner(movie_id)
    and exists (select 1 from children c where c.id = child_id)
  );

create policy "eiga_kid_recommends are updatable by movie owner"
  on eiga_kid_recommends for update to authenticated
  using (eiga_is_movie_owner(movie_id))
  with check (eiga_is_movie_owner(movie_id));

create policy "eiga_kid_recommends are deletable by movie owner"
  on eiga_kid_recommends for delete to authenticated
  using (eiga_is_movie_owner(movie_id));

revoke update on eiga_kid_recommends from anon, authenticated;
grant update (stage) on eiga_kid_recommends to authenticated;

-- ---------------------------------------------------------------------
-- 観た記録(親の映画が見える人なら、誰でも足せる)
-- ---------------------------------------------------------------------
create table if not exists eiga_watches (
  id uuid primary key default gen_random_uuid(),
  movie_id uuid not null references eiga_movies(id) on delete cascade,
  watched_on date not null,
  place text not null check (place in ('theater', 'home')),
  -- 映画館の名前。home のときは空。
  venue text not null default '' check (char_length(venue) <= 50 and (place = 'theater' or venue = '')),
  with_whom text not null check (with_whom in ('alone', 'couple', 'family')),
  rating smallint check (rating is null or rating between 1 and 3),
  kids_reaction smallint check (kids_reaction is null or kids_reaction between 1 and 3),
  comment text not null default '' check (char_length(comment) <= 500),
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_eiga_watches_movie on eiga_watches(movie_id, watched_on);
create index if not exists idx_eiga_watches_created_by on eiga_watches(created_by, watched_on);

alter table eiga_watches enable row level security;

drop policy if exists "eiga_watches are readable by author" on eiga_watches;
drop policy if exists "eiga_watches are insertable by those who can see the movie" on eiga_watches;
drop policy if exists "eiga_watches are updatable by author" on eiga_watches;
drop policy if exists "eiga_watches are deletable by author" on eiga_watches;

-- 記録は書いた人のもの。家族の記録(順位・感想)は、同じ映画でも見えない(ランキングは人ごと)。
create policy "eiga_watches are readable by author"
  on eiga_watches for select to authenticated
  using (created_by = auth.uid());

create policy "eiga_watches are insertable by those who can see the movie"
  on eiga_watches for insert to authenticated
  with check (created_by = auth.uid() and eiga_can_see_movie(movie_id));

create policy "eiga_watches are updatable by author"
  on eiga_watches for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "eiga_watches are deletable by author"
  on eiga_watches for delete to authenticated
  using (created_by = auth.uid());

revoke update on eiga_watches from anon, authenticated;
grant update (watched_on, place, venue, with_whom, rating, kids_reaction, comment) on eiga_watches to authenticated;

drop trigger if exists eiga_watches_touch_updated_at on eiga_watches;
create trigger eiga_watches_touch_updated_at
  before update on eiga_watches
  for each row execute function eiga_touch_updated_at();

-- ---------------------------------------------------------------------
-- 自分だけのランキング(全期間で1本の並び。rank_key の小さい順が上位)
-- ---------------------------------------------------------------------
create table if not exists eiga_rankings (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  movie_id uuid not null references eiga_movies(id) on delete cascade,
  rank_key double precision not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, movie_id)
);

create index if not exists idx_eiga_rankings_order on eiga_rankings(user_id, rank_key);

alter table eiga_rankings enable row level security;

drop policy if exists "eiga_rankings are readable by self" on eiga_rankings;
drop policy if exists "eiga_rankings are insertable by self for visible movies" on eiga_rankings;
drop policy if exists "eiga_rankings are updatable by self" on eiga_rankings;
drop policy if exists "eiga_rankings are deletable by self" on eiga_rankings;

create policy "eiga_rankings are readable by self"
  on eiga_rankings for select to authenticated
  using (user_id = auth.uid());

-- 入れられるのは、自分に見えている映画だけ。
create policy "eiga_rankings are insertable by self for visible movies"
  on eiga_rankings for insert to authenticated
  with check (user_id = auth.uid() and eiga_can_see_movie(movie_id));

create policy "eiga_rankings are updatable by self"
  on eiga_rankings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "eiga_rankings are deletable by self"
  on eiga_rankings for delete to authenticated
  using (user_id = auth.uid());

revoke update on eiga_rankings from anon, authenticated;
grant update (rank_key) on eiga_rankings to authenticated;

drop trigger if exists eiga_rankings_touch_updated_at on eiga_rankings;
create trigger eiga_rankings_touch_updated_at
  before update on eiga_rankings
  for each row execute function eiga_touch_updated_at();

-- ---------------------------------------------------------------------
-- 退会のとき、家族の記録・順位を残す
-- ---------------------------------------------------------------------
-- eiga_watches・eiga_rankings の movie_id と eiga_movies.created_by は、どれも連鎖して消える。そのまま退会すると、
-- 退会する人の映画に家族が付けた観た記録・順位まで消えるので、ほかの人の記録か順位がある映画は、先に持ち主を移す。
-- 移す先は、記録か順位のある人のうち、いま同じ家族にいる人を優先し、その中で最も早い人。
-- **家族を抜けるだけのときは移さない**(映画は本人の手元に残る。docs/SPEC.md §2)。オススメの設定も変えない。
-- 呼ぶのは Edge Function delete-account(service_role)だけ。家族の判定に group_members を使うので、
-- グループの所属を消す前に呼ぶ。何度呼んでも同じ結果になる。
create or replace function eiga_handover_on_account_delete(p_user uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update eiga_movies m
  set created_by = heir.user_id
  from (
    select distinct on (u.movie_id) u.movie_id, u.user_id
    from (
      select movie_id, created_by as user_id, created_at as at from eiga_watches
      union all
      select movie_id, user_id, updated_at from eiga_rankings
    ) u
    where u.user_id <> p_user
    order by
      u.movie_id,
      exists (
        select 1
        from group_members me
        join group_members them on them.group_id = me.group_id
        where me.user_id = p_user and them.user_id = u.user_id
      ) desc,
      u.at,
      u.user_id
  ) heir
  where m.id = heir.movie_id
    and m.created_by = p_user;
$$;

revoke all on function eiga_handover_on_account_delete(uuid) from public;
revoke all on function eiga_handover_on_account_delete(uuid) from anon, authenticated;
