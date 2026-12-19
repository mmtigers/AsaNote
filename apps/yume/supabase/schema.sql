-- ゆめノート固有の表・関数・Storage(docs/SPEC.md §8・§9.2、docs/adr/0001)。
--
-- **共有モード**: あさノート・よるノート・かざるノートと同じ Supabase プロジェクトに適用する(§11 Y2)。
-- 共通表(groups / group_members / children など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、yume_ で始まる表・関数・トリガーと、写真のバケット(yume-photos)だけに触れる
-- (scripts/check-schema-safety.mjs が検査する。例外は、group_members の上のトリガー
-- yume_transfer_items_on_group_leave 1つだけ)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。列の削除・リネームはこの仕組みでは届かない。
--
-- 見られる範囲の考え方: ゆめは「作った人本人と、作った人と同じグループのメンバー」が見られる。
-- 判定は yume_can_see_owner() の1か所に集める(group_members の RLS に頼らない)。
-- 写真・リンク・コメントは、親のゆめが見えるかどうかで決める(ポリシーの中の yume_items への問い合わせには、
-- 問い合わせた人の RLS がかかる)。ひとりで使う人・家族で使う人・家族を抜けた人(ゆめは残る家族へ移る)を、
-- 同じ仕組みで扱える。家族に入る前にひとりで作ったゆめも、入った家族に見える(§9.2)。

-- ---------------------------------------------------------------------
-- 見られる範囲の判定(§9.2)
-- ---------------------------------------------------------------------
-- p_owner が作ったものを、ログイン中の人が見られるか。本人、または同じグループのメンバーなら true。
-- group_members の RLS(自分の行・同じグループの行だけ見える)に左右されないよう、security definer で調べる。
create or replace function yume_can_see_owner(p_owner uuid)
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

-- 未ログイン(anon)からは呼べないようにする(Supabase は public の関数に、anon への実行権限を既定で付ける)。
revoke all on function yume_can_see_owner(uuid) from public;

revoke all on function yume_can_see_owner(uuid) from anon;
grant execute on function yume_can_see_owner(uuid) to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function yume_touch_updated_at()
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
-- 利用者ごとの設定(呼び名・生まれ年。§6・§9.2)
-- ---------------------------------------------------------------------
create table if not exists yume_user_settings (
  -- 退会すると、設定も消える。
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  -- 「自分」のラベルとコメントの作者に出す呼び名。無いときは画面で「作った人」「家族」と出す(§4・§7.2)。
  display_name text check (display_name is null or char_length(display_name) between 1 and 20),
  -- 年齢の「目安の年」(生まれ年 + 年齢)に使う(§5)。
  birth_year integer check (birth_year is null or birth_year between 1900 and 2100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table yume_user_settings enable row level security;

drop policy if exists "yume_user_settings are readable by self or group members" on yume_user_settings;
drop policy if exists "yume_user_settings are insertable by self" on yume_user_settings;
drop policy if exists "yume_user_settings are updatable by self" on yume_user_settings;
drop policy if exists "yume_user_settings are deletable by self" on yume_user_settings;

-- 同じ家族のメンバーは読める(年齢の目安の年と、呼び名の表示に使う)。書けるのは本人だけ。
create policy "yume_user_settings are readable by self or group members"
  on yume_user_settings for select to authenticated
  using (yume_can_see_owner(user_id));

create policy "yume_user_settings are insertable by self"
  on yume_user_settings for insert to authenticated
  with check (user_id = auth.uid());

create policy "yume_user_settings are updatable by self"
  on yume_user_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "yume_user_settings are deletable by self"
  on yume_user_settings for delete to authenticated
  using (user_id = auth.uid());

revoke update on yume_user_settings from anon, authenticated;
grant update (display_name, birth_year) on yume_user_settings to authenticated;

drop trigger if exists yume_user_settings_touch_updated_at on yume_user_settings;
create trigger yume_user_settings_touch_updated_at
  before update on yume_user_settings
  for each row execute function yume_touch_updated_at();

-- ---------------------------------------------------------------------
-- ゆめ(§4・§5・§7.1)
-- ---------------------------------------------------------------------
create table if not exists yume_items (
  -- 端末で決めて送る(再試行しても同じ行になり、二重に足されない。§9.3)。
  id uuid primary key default gen_random_uuid(),
  -- 作った人。見られる範囲はこの人で決まる。ひとりで使っていた人が退会すると、ゆめも連鎖して消える。
  -- 家族がいれば、家族を抜けるとき(退会を含む)に残るメンバーへ移る(下のトリガー)。
  created_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 100),
  memo text not null default '' check (char_length(memo) <= 2000),
  -- 誰の夢か。ラベルだけで、見える人は変わらない(§4)。
  label text not null default 'family' check (label in ('family', 'couple', 'self')),
  -- いつごろ(§5)。組み合わせは下の yume_items_when_check で正しいものだけを許す。
  when_kind text not null default 'undecided' check (when_kind in ('year', 'age', 'trigger', 'undecided')),
  when_year integer check (when_year is null or when_year between 1900 and 2200),
  when_age integer check (when_age is null or when_age between 0 and 120),
  -- 年齢の「誰か」。子ども・利用者のどちらか1人。消えたら null になり、下のトリガーで「未定」に戻す。
  when_child_id uuid references children(id) on delete set null,
  when_user_id uuid references auth.users(id) on delete set null,
  when_trigger text check (when_trigger is null or char_length(when_trigger) between 1 and 50),
  -- 風船の色。null なら、誰の夢かで決まる色(家族みんな=空色、夫婦=ピンク、自分=黄。§6.3)。
  balloon_color text check (balloon_color is null or balloon_color in ('sky', 'pink', 'yellow', 'green', 'purple')),
  -- 絵(絵文字1つを想定。結合文字を含む絵文字があるため、文字数は少し余裕を持たせる)。null なら ✨。
  emoji text check (emoji is null or char_length(emoji) between 1 and 16),
  -- 叶った日(日本時間の日付)と感想(§7.1)。叶っていなければ両方 null。
  fulfilled_on date,
  fulfilled_note text check (fulfilled_note is null or char_length(fulfilled_note) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yume_items_when_check check (
    (when_kind = 'year' and when_year is not null and when_age is null
      and when_child_id is null and when_user_id is null and when_trigger is null)
    or (when_kind = 'age' and when_year is null and when_age is not null and when_trigger is null
      and ((when_child_id is null) <> (when_user_id is null)))
    or (when_kind = 'trigger' and when_year is null and when_age is null
      and when_child_id is null and when_user_id is null and when_trigger is not null)
    or (when_kind = 'undecided' and when_year is null and when_age is null
      and when_child_id is null and when_user_id is null and when_trigger is null)
  ),
  constraint yume_items_fulfilled_check check (fulfilled_note is null or fulfilled_on is not null)
);

create index if not exists idx_yume_items_created_by on yume_items(created_by);
create index if not exists idx_yume_items_when_child_id on yume_items(when_child_id);
create index if not exists idx_yume_items_when_user_id on yume_items(when_user_id);

alter table yume_items enable row level security;

drop policy if exists "yume_items are readable by owner or group members" on yume_items;
drop policy if exists "yume_items are insertable by self" on yume_items;
drop policy if exists "yume_items are updatable by owner or group members" on yume_items;
drop policy if exists "yume_items are deletable by owner or group members" on yume_items;

create policy "yume_items are readable by owner or group members"
  on yume_items for select to authenticated
  using (yume_can_see_owner(created_by));

-- 足すときは、自分の名前で(§9.2)。
create policy "yume_items are insertable by self"
  on yume_items for insert to authenticated
  with check (created_by = auth.uid());

-- 家族のメンバーなら、誰が作ったゆめでも直せる・消せる(§2)。
create policy "yume_items are updatable by owner or group members"
  on yume_items for update to authenticated
  using (yume_can_see_owner(created_by))
  with check (yume_can_see_owner(created_by));

create policy "yume_items are deletable by owner or group members"
  on yume_items for delete to authenticated
  using (yume_can_see_owner(created_by));

-- 画面から直せる列だけを更新できるようにする(作った人・作った日時を書き換えて所有を移させない)。
revoke update on yume_items from anon, authenticated;
grant update (
  title, memo, label, when_kind, when_year, when_age, when_child_id, when_user_id, when_trigger,
  balloon_color, emoji, fulfilled_on, fulfilled_note
) on yume_items to authenticated;

drop trigger if exists yume_items_touch_updated_at on yume_items;
create trigger yume_items_touch_updated_at
  before update on yume_items
  for each row execute function yume_touch_updated_at();

-- 年齢の「誰か」は、ログイン中の人が見られる子ども・利用者に限る(別の家族の子どもを指させない)。
-- 変わるときだけ確かめる(家族を抜けた人の子どもを指したままのゆめも、ほかの列は直せるようにする)。
-- SECURITY INVOKER(既定)なので、children への問い合わせは children の RLS(見える子どもだけ)に従う。
-- 外部キーの「削除で null」による更新は、null なので確かめない。
create or replace function yume_items_check_when_target()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.when_child_id is not null
    and (tg_op = 'INSERT' or new.when_child_id is distinct from old.when_child_id)
    and not exists (select 1 from children c where c.id = new.when_child_id) then
    raise exception 'yume_when_target_not_accessible' using errcode = '42501';
  end if;

  if new.when_user_id is not null
    and (tg_op = 'INSERT' or new.when_user_id is distinct from old.when_user_id)
    and not yume_can_see_owner(new.when_user_id) then
    raise exception 'yume_when_target_not_accessible' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists yume_items_check_when_target on yume_items;
create trigger yume_items_check_when_target
  before insert or update of when_child_id, when_user_id on yume_items
  for each row execute function yume_items_check_when_target();

-- 年齢の「誰か」(子ども・利用者)が削除されたら、そのゆめを「未定」に戻し、メモに元の時期を残す(§5)。
-- 外部キーの「削除で null」は、相手の行を消した後に動くため、相手の名前はもう読めない。
-- そのため、メモには名前ではなく「子ども」「家族」と残す。
-- メモが上限(2000文字)を超えないよう、元のメモの末尾を詰めてから足す。
create or replace function yume_items_reset_lost_age_target()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_note text;
begin
  if new.when_kind = 'age' and new.when_child_id is null and new.when_user_id is null
    and (old.when_child_id is not null or old.when_user_id is not null) then
    v_note := format(
      '(もとは%sが%s歳のとき)',
      case when old.when_child_id is not null then '子ども' else '家族' end,
      old.when_age
    );
    new.memo := case
      when new.memo = '' then v_note
      else left(new.memo, 2000 - char_length(v_note) - 1) || E'\n' || v_note
    end;
    new.when_kind := 'undecided';
    new.when_age := null;
  end if;
  return new;
end;
$$;

drop trigger if exists yume_items_reset_lost_age_target on yume_items;
create trigger yume_items_reset_lost_age_target
  before update on yume_items
  for each row execute function yume_items_reset_lost_age_target();

-- ---------------------------------------------------------------------
-- 家族を抜けたとき、抜ける人が作ったゆめを残るメンバーへ移す(§9.2・§11 Y7、ADR 0001)
-- ---------------------------------------------------------------------
-- あさノートの transfer_children_on_group_leave(ルートの supabase/schema.sql)と同じ考え方。ルートの関数は変えず、
-- group_members の上に、ゆめノート用のトリガーを1つ足す(共通表に足す唯一のもの)。
-- 移す先は、同じグループに残るメンバーのうち最も早く参加した人(joined_at が最も古い人。同時刻は user_id 順)。
-- 残る人がいなければ何もしない(ひとりに戻った人のゆめは、その人に残る)。
-- 同じグループの複数の人が同時に抜けても移す先がぶれないよう、グループの行をロックしてから選ぶ。
-- 写真・リンク・コメントは、ゆめに付いたまま動かない。
create or replace function yume_transfer_items_on_group_leave()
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

  update yume_items
  set created_by = v_new_owner
  where created_by = old.user_id;

  return old;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない。
revoke all on function yume_transfer_items_on_group_leave() from public;

revoke all on function yume_transfer_items_on_group_leave() from anon, authenticated;

drop trigger if exists yume_transfer_items_on_group_leave on group_members;
create trigger yume_transfer_items_on_group_leave
  before delete on group_members
  for each row execute function yume_transfer_items_on_group_leave();

-- ---------------------------------------------------------------------
-- 写真(§8)。1件のゆめにつき5枚まで(感想の写真も含めた合計)
-- ---------------------------------------------------------------------
create table if not exists yume_item_photos (
  -- 端末で決めて送る(再試行しても同じ行になる)。
  id uuid primary key default gen_random_uuid(),
  -- ゆめを削除すると写真の行も消える(写真の実体は、画面が先に消す)。
  item_id uuid not null references yume_items(id) on delete cascade,
  -- 写真を足した人。退会しても写真は家族に残すので、null にする。
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  -- バケット yume-photos の中のパス。足した人のフォルダの、ゆめの id の下に、写真の id で置く。
  -- 形を固定して、ほかの人の写真を自分のゆめの写真として指せないようにする。
  image_path text not null,
  width integer not null check (width between 1 and 4000),
  height integer not null check (height between 1 and 4000),
  -- 叶ったときの感想の写真か(§7.1)。
  for_fulfilled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint yume_item_photos_path_check check (
    image_path = created_by::text || '/' || item_id::text || '/' || id::text || '.jpg' or created_by is null
  )
);

create index if not exists idx_yume_item_photos_item on yume_item_photos(item_id, created_at);
create index if not exists idx_yume_item_photos_image_path on yume_item_photos(image_path);

alter table yume_item_photos enable row level security;

drop policy if exists "yume_item_photos are readable by those who can see the item" on yume_item_photos;
drop policy if exists "yume_item_photos are insertable by those who can see the item" on yume_item_photos;
drop policy if exists "yume_item_photos are deletable by those who can see the item" on yume_item_photos;

create policy "yume_item_photos are readable by those who can see the item"
  on yume_item_photos for select to authenticated
  using (exists (select 1 from yume_items i where i.id = yume_item_photos.item_id));

create policy "yume_item_photos are insertable by those who can see the item"
  on yume_item_photos for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from yume_items i where i.id = yume_item_photos.item_id)
  );

create policy "yume_item_photos are deletable by those who can see the item"
  on yume_item_photos for delete to authenticated
  using (exists (select 1 from yume_items i where i.id = yume_item_photos.item_id));

-- 写真の行は更新しない(足す・消すだけ)。
revoke update on yume_item_photos from anon, authenticated;

-- ---------------------------------------------------------------------
-- リンク(§8)。1件のゆめにつき5件まで
-- ---------------------------------------------------------------------
create table if not exists yume_item_links (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references yume_items(id) on delete cascade,
  -- https:// か http:// で始まる URL だけ(javascript: などを置かせない)。
  url text not null check (char_length(url) <= 2000 and url ~* '^https?://[^[:space:]]+$'),
  title text check (title is null or char_length(title) between 1 and 100),
  created_at timestamptz not null default now()
);

create index if not exists idx_yume_item_links_item on yume_item_links(item_id, created_at);

alter table yume_item_links enable row level security;

drop policy if exists "yume_item_links are readable by those who can see the item" on yume_item_links;
drop policy if exists "yume_item_links are insertable by those who can see the item" on yume_item_links;
drop policy if exists "yume_item_links are deletable by those who can see the item" on yume_item_links;

create policy "yume_item_links are readable by those who can see the item"
  on yume_item_links for select to authenticated
  using (exists (select 1 from yume_items i where i.id = yume_item_links.item_id));

create policy "yume_item_links are insertable by those who can see the item"
  on yume_item_links for insert to authenticated
  with check (exists (select 1 from yume_items i where i.id = yume_item_links.item_id));

create policy "yume_item_links are deletable by those who can see the item"
  on yume_item_links for delete to authenticated
  using (exists (select 1 from yume_items i where i.id = yume_item_links.item_id));

-- リンクの行は更新しない(足す・消すだけ)。
revoke update on yume_item_links from anon, authenticated;

-- 写真・リンクの数の上限(画面でも止めるが、DB でも止める)。
-- 同じゆめへ同時に足しても上限を超えないよう、ゆめの行をロックしてから数える。
-- security definer にして、RLS に関係なく、そのゆめの全件を数える。
create or replace function yume_limit_item_children()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform 1 from yume_items where id = new.item_id for no key update;

  if tg_table_name = 'yume_item_photos' then
    select count(*) into v_count from yume_item_photos where item_id = new.item_id;
    if v_count >= 5 then
      raise exception 'yume_item_photo_limit'
        using hint = '写真は1件のゆめに5枚までです。';
    end if;
  else
    select count(*) into v_count from yume_item_links where item_id = new.item_id;
    if v_count >= 5 then
      raise exception 'yume_item_link_limit'
        using hint = 'リンクは1件のゆめに5件までです。';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function yume_limit_item_children() from public;

revoke all on function yume_limit_item_children() from anon, authenticated;

drop trigger if exists yume_item_photos_limit on yume_item_photos;
create trigger yume_item_photos_limit
  before insert on yume_item_photos
  for each row execute function yume_limit_item_children();

drop trigger if exists yume_item_links_limit on yume_item_links;
create trigger yume_item_links_limit
  before insert on yume_item_links
  for each row execute function yume_limit_item_children();

-- ---------------------------------------------------------------------
-- コメント(§7.2)
-- ---------------------------------------------------------------------
create table if not exists yume_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references yume_items(id) on delete cascade,
  -- 書いた人。退会してもコメントは残し、画面で「元メンバー」と出す。
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  body text not null check (char_length(body) between 1 and 200 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_yume_comments_item on yume_comments(item_id, created_at);

alter table yume_comments enable row level security;

drop policy if exists "yume_comments are readable by those who can see the item" on yume_comments;
drop policy if exists "yume_comments are insertable by self on visible items" on yume_comments;
drop policy if exists "yume_comments are updatable by author" on yume_comments;
drop policy if exists "yume_comments are deletable by author" on yume_comments;

create policy "yume_comments are readable by those who can see the item"
  on yume_comments for select to authenticated
  using (exists (select 1 from yume_items i where i.id = yume_comments.item_id));

create policy "yume_comments are insertable by self on visible items"
  on yume_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from yume_items i where i.id = yume_comments.item_id)
  );

-- 直す・消すのは、書いた人だけ(§2・§7.2)。見られるゆめのコメントに限る。
create policy "yume_comments are updatable by author"
  on yume_comments for update to authenticated
  using (user_id = auth.uid() and exists (select 1 from yume_items i where i.id = yume_comments.item_id))
  with check (user_id = auth.uid());

create policy "yume_comments are deletable by author"
  on yume_comments for delete to authenticated
  using (user_id = auth.uid() and exists (select 1 from yume_items i where i.id = yume_comments.item_id));

-- 画面から直せるのは本文だけ。
revoke update on yume_comments from anon, authenticated;
grant update (body) on yume_comments to authenticated;

drop trigger if exists yume_comments_touch_updated_at on yume_comments;
create trigger yume_comments_touch_updated_at
  before update on yume_comments
  for each row execute function yume_touch_updated_at();

-- ---------------------------------------------------------------------
-- 写真の実体(Storage。非公開のバケット。§8)
-- ---------------------------------------------------------------------
-- 置き場所は `<足した人の id>/<ゆめの id>/<写真の id>.jpg`。
-- 端末は、写真を先に送ってから写真の行を作る(行があるのに写真が無い、を作らない)。
-- 消すときは、写真の実体を先に消してから行を消す(ゆめの削除も同じ)。
insert into storage.buckets (id, name, public)
values ('yume-photos', 'yume-photos', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists yume_item_photos_storage_cleanup on yume_item_photos;
create trigger yume_item_photos_storage_cleanup
  after update of image_path or delete on yume_item_photos
  for each row execute function storage_cleanup_enqueue('yume-photos', 'image_path');

-- その写真を使っている写真の行があるか(RLS に関係なく調べる)。家族を抜けた人が、自分のフォルダにある写真
-- (残った家族のゆめが使っている)を消せないようにするため。
create or replace function yume_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from yume_item_photos where image_path = p_name);
$$;

revoke all on function yume_storage_path_in_use(text) from public;

revoke all on function yume_storage_path_in_use(text) from anon;
grant execute on function yume_storage_path_in_use(text) to authenticated;

drop policy if exists "yume photos are readable by those who can see the item or unused own" on storage.objects;
drop policy if exists "yume photos are uploadable into own folder" on storage.objects;
drop policy if exists "yume photos are deletable by those who can see the item or unused own" on storage.objects;

-- 見られるのは、見られるゆめの写真の行が使っている写真(写真の行の RLS を通す)と、自分のフォルダにあって
-- どの行も使っていない写真(保存に失敗したときの後始末。削除は対象の行を読める必要があるため)。
create policy "yume photos are readable by those who can see the item or unused own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'yume-photos'
    and (
      exists (select 1 from yume_item_photos p where p.image_path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not yume_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない(同じ id の写真は1つだけ)。
create policy "yume photos are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'yume-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "yume photos are deletable by those who can see the item or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'yume-photos'
    and (
      exists (select 1 from yume_item_photos p where p.image_path = storage.objects.name)
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not yume_storage_path_in_use(name)
      )
    )
  );
