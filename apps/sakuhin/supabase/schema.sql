-- かざるノート固有の表・関数・Storage(docs/SPEC.md §8・§9.2)。
--
-- **共有モード**: あさノート・よるノートと同じ Supabase プロジェクトに適用する(§11 D7)。
-- 共通表(groups / group_members / children など)の定義の正は、ルートの supabase/schema.sql(あさノート)。
-- このファイルは、sakuhin_ で始まる表・関数・トリガーと、写真のバケット(sakuhin-works)だけに触れる
-- (scripts/check-schema-safety.mjs が検査する。例外は、children の削除を止めるトリガー1つだけ)。
--
-- 冪等に書く(create table if not exists / drop policy if exists → create policy / create or replace function)。
-- 何度流しても同じ結果になる(CI・権限のテストでも2回適用して確かめる)。列の削除・リネームはこの仕組みでは届かない。
--
-- 見られる範囲の考え方: 作品・写真は「その子どもを見られる人」が見られる。子どもを見られる人は、
-- 共通表 children の RLS(登録した人と、その人と同じグループのメンバー)で決まる。ポリシーの中の
-- children への問い合わせには、問い合わせた人の RLS がかかるので、子どもの見える範囲がそのまま作品に及ぶ。
-- ひとりで使う人・家族で使う人・家族を抜けた人(子どもは残る家族へ移る)を、同じ仕組みで扱える。

-- ---------------------------------------------------------------------
-- 子どもごとの設定(館の名前)。誕生日は共通の children.birth_date(§11 D8)。
-- ---------------------------------------------------------------------
create table if not exists sakuhin_child_settings (
  child_id uuid primary key references children(id) on delete cascade,
  -- 空なら、画面で「〇〇ちゃん美術館」(〇〇は子どもの名前)と表示する。
  museum_name text check (museum_name is null or char_length(museum_name) between 1 and 30),
  updated_at timestamptz not null default now()
);

alter table sakuhin_child_settings enable row level security;

drop policy if exists "sakuhin_child_settings are readable by those who can see the child" on sakuhin_child_settings;
drop policy if exists "sakuhin_child_settings are insertable by those who can see the child" on sakuhin_child_settings;
drop policy if exists "sakuhin_child_settings are updatable by those who can see the child" on sakuhin_child_settings;
drop policy if exists "sakuhin_child_settings are deletable by those who can see the child" on sakuhin_child_settings;

create policy "sakuhin_child_settings are readable by those who can see the child"
  on sakuhin_child_settings for select to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_child_settings.child_id));

create policy "sakuhin_child_settings are insertable by those who can see the child"
  on sakuhin_child_settings for insert to authenticated
  with check (exists (select 1 from children c where c.id = sakuhin_child_settings.child_id));

create policy "sakuhin_child_settings are updatable by those who can see the child"
  on sakuhin_child_settings for update to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_child_settings.child_id))
  with check (exists (select 1 from children c where c.id = sakuhin_child_settings.child_id));

create policy "sakuhin_child_settings are deletable by those who can see the child"
  on sakuhin_child_settings for delete to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_child_settings.child_id));

-- 画面から更新できるのは館の名前だけ(child_id を別の子どもへ付け替えさせない)。
revoke update on sakuhin_child_settings from anon, authenticated;
grant update (museum_name) on sakuhin_child_settings to authenticated;

-- ---------------------------------------------------------------------
-- 作品(§5.3)
-- ---------------------------------------------------------------------
create table if not exists sakuhin_works (
  -- 端末で決めて送る(再試行しても同じ行になり、二重に収蔵されない。§7)。
  id uuid primary key default gen_random_uuid(),
  -- 子どもを削除すると作品も消える。ただし画面からの子どもの削除は、作品があるうちはトリガーで止める(下)。
  -- 止めないのは退会(アカウントの削除)の連鎖だけ(§11 D11)。
  child_id uuid not null references children(id) on delete cascade,
  -- 収蔵した人。退会しても作品は家族に残す(§12 C1)ので、null にする。
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  made_on date not null,
  title text not null default '' check (char_length(title) <= 50),
  -- 種類(絵 / 工作 / 書写・文字 / その他)。表示名は画面の定義(1か所)で持つ。
  kind text not null default 'drawing' check (kind in ('drawing', 'craft', 'calligraphy', 'other')),
  memo text not null default '' check (char_length(memo) <= 200),
  -- 額縁(§6.1)。銅・銀・金。
  frame text not null default 'copper' check (frame in ('copper', 'silver', 'gold')),
  is_featured boolean not null default false,
  -- 写真の置き場所(バケット sakuhin-works の中のパス)。送った人のフォルダに、作品の id で置く(形の決まりは下)。
  image_path text not null,
  thumb_path text not null,
  width integer not null check (width between 1 and 4000),
  height integer not null check (height between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 写真の置き場所の形。収蔵したときは `<送った人の id>/<作品の id>.jpg`、写真を直したとき(§5.5)は
-- `<送った人の id>/<作品の id>-<8桁の英数字>.jpg`。サムネイルは、同じ名前に `_thumb` を付けたもの。
-- 直すのは収蔵した人とは限らない(家族の誰でも直せる)ので、フォルダは created_by に固定しない。
-- 自分のフォルダに限ることは、下のトリガー sakuhin_check_photo_owner で確かめる。
alter table sakuhin_works drop constraint if exists sakuhin_works_image_path_check;
alter table sakuhin_works add constraint sakuhin_works_image_path_check
  check (image_path ~ ('^[0-9a-f-]{36}/' || id::text || '(-[0-9a-f]{8})?[.]jpg$'));
alter table sakuhin_works drop constraint if exists sakuhin_works_thumb_path_check;
alter table sakuhin_works add constraint sakuhin_works_thumb_path_check
  check (thumb_path = regexp_replace(image_path, '[.]jpg$', '_thumb.jpg'));

create index if not exists idx_sakuhin_works_child_made_on on sakuhin_works(child_id, made_on desc);
create index if not exists idx_sakuhin_works_image_path on sakuhin_works(image_path);
create index if not exists idx_sakuhin_works_thumb_path on sakuhin_works(thumb_path);

alter table sakuhin_works enable row level security;

drop policy if exists "sakuhin_works are readable by those who can see the child" on sakuhin_works;
drop policy if exists "sakuhin_works are insertable by those who can see the child" on sakuhin_works;
drop policy if exists "sakuhin_works are updatable by those who can see the child" on sakuhin_works;
drop policy if exists "sakuhin_works are deletable by those who can see the child" on sakuhin_works;

create policy "sakuhin_works are readable by those who can see the child"
  on sakuhin_works for select to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_works.child_id));

-- 収蔵は、自分の名前で、見られる子どもに対してだけ。
create policy "sakuhin_works are insertable by those who can see the child"
  on sakuhin_works for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from children c where c.id = sakuhin_works.child_id)
  );

-- 家族のメンバーなら、誰が収蔵した作品でも直せる(§2)。作者(子ども)を直すときも、見られる子どもに限る。
create policy "sakuhin_works are updatable by those who can see the child"
  on sakuhin_works for update to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_works.child_id))
  with check (exists (select 1 from children c where c.id = sakuhin_works.child_id));

create policy "sakuhin_works are deletable by those who can see the child"
  on sakuhin_works for delete to authenticated
  using (exists (select 1 from children c where c.id = sakuhin_works.child_id));

-- 「実物保管」は、デジタルだけで完結する方針に合わせて廃止した(SPEC §1.3)。既に作った表からは列を落とす。
-- 列を落とすと、その列への更新の権限も一緒に消える。
alter table sakuhin_works drop column if exists keep_original;

-- 額縁を、木・白・黒・金・カラフル・自動 から 銅・銀・金 に変えた。既に作った表の値と制約・既定値を置き換える
-- (木・自動 → 銅、白・黒 → 銀、カラフル・金 → 金)。何度流しても同じ結果になる。
alter table sakuhin_works drop constraint if exists sakuhin_works_frame_check;
update sakuhin_works
  set frame = case frame when 'white' then 'silver' when 'black' then 'silver' when 'color' then 'gold' else 'copper' end
  where frame not in ('copper', 'silver', 'gold');
alter table sakuhin_works alter column frame set default 'copper';
alter table sakuhin_works add constraint sakuhin_works_frame_check check (frame in ('copper', 'silver', 'gold'));

-- ゴミ箱(削除の取り消し)。削除すると、行も写真も消さずに、ここへ削除した日時を入れる(null = 通常の作品)。
-- 戻すときは null に戻す。完全に消すのは、ゴミ箱の画面から(行と写真を消す。期限での自動削除はしない)。
-- 見られる人・戻せる人は、これまでの更新と同じ(RLS は変えない。写真の権限も、行が残るのでそのまま使える)。
alter table sakuhin_works add column if not exists deleted_at timestamptz;

-- 画面から直せる列だけを更新できるようにする(収蔵した人は変えさせない)。
-- 写真の置き場所と大きさは、写真を直すとき(§5.5)に変える。指せるのは自分が送った写真だけ(下のトリガー)。
revoke update on sakuhin_works from anon, authenticated;
grant update (child_id, made_on, title, kind, memo, frame, is_featured, deleted_at, image_path, thumb_path, width, height) on sakuhin_works to authenticated;

-- 更新日時はサーバーで付ける(端末の時計に頼らない)。
create or replace function sakuhin_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists sakuhin_works_touch_updated_at on sakuhin_works;
create trigger sakuhin_works_touch_updated_at
  before update on sakuhin_works
  for each row execute function sakuhin_touch_updated_at();

-- 写真の置き場所を決める・変えるときは、自分のフォルダに限る(ほかの人の写真を、自分の作品として指せないようにする)。
-- サムネイルは check 制約で本体と同じフォルダになるので、本体だけを見ればよい。
-- サーバーの処理(service role など。auth.uid() が無い)は止めない。
create or replace function sakuhin_check_photo_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.image_path is not distinct from old.image_path then
    return new;
  end if;
  if auth.uid() is not null and split_part(new.image_path, '/', 1) <> auth.uid()::text then
    raise exception 'sakuhin_photo_not_own'
      using hint = '自分が送った写真だけを、作品の写真にできます。';
  end if;
  return new;
end;
$$;

drop trigger if exists sakuhin_works_check_photo_owner on sakuhin_works;
create trigger sakuhin_works_check_photo_owner
  before insert or update of image_path on sakuhin_works
  for each row execute function sakuhin_check_photo_owner();

drop trigger if exists sakuhin_child_settings_touch_updated_at on sakuhin_child_settings;
create trigger sakuhin_child_settings_touch_updated_at
  before update on sakuhin_child_settings
  for each row execute function sakuhin_touch_updated_at();

-- ---------------------------------------------------------------------
-- 作品の補足写真(最大3枚。補正なしで、撮ったまま)。額縁に入れる主写真は作品の image_path の1枚だけ。
-- ---------------------------------------------------------------------
create table if not exists sakuhin_work_photos (
  -- 端末で決めて送る(再試行しても同じ行になる)。
  id uuid primary key default gen_random_uuid(),
  -- 作品を削除すると補足写真の行も消える(写真の実体は、画面が先に消す)。
  work_id uuid not null references sakuhin_works(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  -- バケット sakuhin-works の中のパス。形を固定して、ほかの人の写真を指せないようにする。
  image_path text not null,
  width integer not null check (width between 1 and 4000),
  height integer not null check (height between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint sakuhin_work_photos_path_check check (image_path = created_by::text || '/' || id::text || '_extra.jpg' or created_by is null)
);

create index if not exists idx_sakuhin_work_photos_work on sakuhin_work_photos(work_id, created_at);
create index if not exists idx_sakuhin_work_photos_image_path on sakuhin_work_photos(image_path);

alter table sakuhin_work_photos enable row level security;

drop policy if exists "sakuhin_work_photos are readable by those who can see the work" on sakuhin_work_photos;
drop policy if exists "sakuhin_work_photos are insertable by those who can see the work" on sakuhin_work_photos;
drop policy if exists "sakuhin_work_photos are deletable by those who can see the work" on sakuhin_work_photos;

-- 作品を見られる人(=その子どもを見られる人)が、補足写真も見られる・足せる・消せる。
create policy "sakuhin_work_photos are readable by those who can see the work"
  on sakuhin_work_photos for select to authenticated
  using (exists (select 1 from sakuhin_works w where w.id = sakuhin_work_photos.work_id));

create policy "sakuhin_work_photos are insertable by those who can see the work"
  on sakuhin_work_photos for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from sakuhin_works w where w.id = sakuhin_work_photos.work_id)
  );

create policy "sakuhin_work_photos are deletable by those who can see the work"
  on sakuhin_work_photos for delete to authenticated
  using (exists (select 1 from sakuhin_works w where w.id = sakuhin_work_photos.work_id));

-- 補足写真の行は更新しない(足す・消すだけ)。
revoke update on sakuhin_work_photos from anon, authenticated;

-- 1つの作品に付けられるのは3枚まで(画面でも止めるが、DB でも止める)。
-- 同時に足しても上限を超えないよう、親の作品の行をロックしてから数える(ごはん・ゆめ・かでんと同じ形。#495)。
-- for no key update は、補足写真の外部キーの確認(key share)とは衝突しない。補足写真を足せるのは
-- 作品を見られる人で、その人は作品を更新もできる(更新のポリシーが同じ条件)ため、ロックも取れる。
create or replace function sakuhin_limit_work_photos()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform 1 from sakuhin_works where id = new.work_id for no key update;
  if (select count(*) from sakuhin_work_photos where work_id = new.work_id) >= 3 then
    raise exception 'sakuhin_work_photo_limit'
      using hint = '補足写真は1つの作品に3枚までです。';
  end if;
  return new;
end;
$$;

drop trigger if exists sakuhin_work_photos_limit on sakuhin_work_photos;
create trigger sakuhin_work_photos_limit
  before insert on sakuhin_work_photos
  for each row execute function sakuhin_limit_work_photos();

-- ---------------------------------------------------------------------
-- 作品がある子どもは、画面から削除できない(§11 D11)
-- ---------------------------------------------------------------------
-- あさノート・よるノートの「共有」画面で子どもを削除すると、外部キーの連鎖で作品まで消えてしまう。
-- 記念の作品が別のアプリでの操作で消えないよう、ログイン中の利用者による削除(auth.uid() がある)を止める。
-- 退会(service role によるアカウントの削除。auth.uid() が無い)の連鎖は止めない(止めると退会できなくなる)。
-- 画面は、エラーの文言 sakuhin_child_has_works を見て案内を出す(@note/core の子どもの削除)。
create or replace function sakuhin_prevent_child_delete_with_works()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and exists (select 1 from sakuhin_works where child_id = old.id) then
    raise exception 'sakuhin_child_has_works'
      using hint = 'かざるノートに作品があるため、この子どもは削除できません。';
  end if;
  return old;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない(#496)。
-- トリガーとしての実行には、削除した人の実行権は要らない。
revoke all on function sakuhin_prevent_child_delete_with_works() from public;
revoke all on function sakuhin_prevent_child_delete_with_works() from anon, authenticated;

drop trigger if exists sakuhin_keep_child_with_works on children;
create trigger sakuhin_keep_child_with_works
  before delete on children
  for each row execute function sakuhin_prevent_child_delete_with_works();

-- ---------------------------------------------------------------------
-- 写真(Storage。非公開のバケット。§8)
-- ---------------------------------------------------------------------
-- 置き場所は `<送った人の id>/<作品の id>.jpg` と `<送った人の id>/<作品の id>_thumb.jpg`
-- (写真を直したあとは、作品の id の後ろに `-<8桁の英数字>` が付く)。
-- 端末は、写真を先に送ってから作品の行を作る(行があるのに写真が無い、を作らない。§5.6・§7)。
insert into storage.buckets (id, name, public)
values ('sakuhin-works', 'sakuhin-works', false)
on conflict (id) do nothing;

-- 写真の行が消えたら(直接の削除でも、親の行の削除による連鎖でも)、ファイルを「消す予定」に入れる。
-- 端末からは自分のフォルダのファイルしか消せず、家族が付けた写真や、連鎖で消えた行の写真が残るため、
-- 権限のある Edge Function(cleanup-storage)が後で消す(関数と表は共通表の正。ルートの supabase/schema.sql。#492)。
drop trigger if exists sakuhin_works_storage_cleanup on sakuhin_works;
create trigger sakuhin_works_storage_cleanup
  after update of image_path, thumb_path or delete on sakuhin_works
  for each row execute function storage_cleanup_enqueue('sakuhin-works', 'image_path', 'thumb_path');
drop trigger if exists sakuhin_work_photos_storage_cleanup on sakuhin_work_photos;
create trigger sakuhin_work_photos_storage_cleanup
  after update of image_path or delete on sakuhin_work_photos
  for each row execute function storage_cleanup_enqueue('sakuhin-works', 'image_path');

-- その写真を使っている作品があるか(RLS に関係なく調べる)。家族を抜けた人が、自分のフォルダにある写真
-- (残った家族の作品が使っている)を消せないようにするため。
create or replace function sakuhin_storage_path_in_use(p_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from sakuhin_works where image_path = p_name or thumb_path = p_name)
      or exists (select 1 from sakuhin_work_photos where image_path = p_name);
$$;

-- 使うのは、ログインした利用者だけ(下の Storage のポリシー。to authenticated)。Supabase は新しい関数に
-- anon にも実行権を自動で付けるため、anon からも外す(ほかのアプリと同じ。#495・#496)。
revoke all on function sakuhin_storage_path_in_use(text) from public;
revoke all on function sakuhin_storage_path_in_use(text) from anon;
grant execute on function sakuhin_storage_path_in_use(text) to authenticated;

drop policy if exists "sakuhin works photos are readable by those who can see the work" on storage.objects;
drop policy if exists "sakuhin works photos are uploadable into own folder" on storage.objects;
drop policy if exists "sakuhin works photos are deletable by those who can see the work or unused own" on storage.objects;

-- 見られるのは、見られる作品が使っている写真(作品の RLS を通す)と、自分のフォルダにあって
-- どの作品も使っていない写真(収蔵に失敗したときの後始末。削除は対象の行を読める必要があるため)。
create policy "sakuhin works photos are readable by those who can see the work"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'sakuhin-works'
    and (
      exists (
        select 1 from sakuhin_works w
        where w.image_path = storage.objects.name or w.thumb_path = storage.objects.name
      )
      or exists (
        select 1 from sakuhin_work_photos p
        where p.image_path = storage.objects.name
      )
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not sakuhin_storage_path_in_use(name)
      )
    )
  );

-- 送れるのは、自分のフォルダへだけ。上書き(update)は許さない(写真を直すときも、別の名前で送る)。
create policy "sakuhin works photos are uploadable into own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sakuhin-works'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 消せるのは、見られる作品が使っている写真(作品の削除のとき)と、
-- 自分のフォルダにあって、どの作品も使っていない写真(収蔵に失敗したときの後始末)。
create policy "sakuhin works photos are deletable by those who can see the work or unused own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sakuhin-works'
    and (
      exists (
        select 1 from sakuhin_works w
        where w.image_path = storage.objects.name or w.thumb_path = storage.objects.name
      )
      or exists (
        select 1 from sakuhin_work_photos p
        where p.image_path = storage.objects.name
      )
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and not sakuhin_storage_path_in_use(name)
      )
    )
  );
