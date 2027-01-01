# 共有の本番DBのバックアップと復旧

| 項目 | 内容 |
|---|---|
| 作成 | 2026-12-31(ブランチ `main` の `67fe9d2` を元に作成) |
| 対象 | あさ・よる・かざる・ゆめ・ごはん・いえ・かでん・お酒・えいが・たび が共有する Supabase プロジェクト(DB と写真) |
| 対象外 | おやノート(専用のプロジェクト。[apps/oya/docs/backup.md](../apps/oya/docs/backup.md)) |
| 更新するとき | 表・写真のバケットを足したとき、Supabase のプランを変えたとき、実際に書き出し・復旧をしたとき |

> **本番ではまだ一度も実行していない。** どこまで確かめたかは、下の「確かめた範囲」。
> 初めて書き出したら、実際に動いたコマンドに直し、「実施記録」に1行足すこと。

## 先に知っておくこと

- **自動のバックアップがあるとは限らない。** Supabase の自動バックアップは有料プランだけで、無料プランは自分で書き出すよう案内されている
  ([Database Backups](https://supabase.com/docs/guides/platform/backups))。このプロジェクトのプランはリポジトリからは分からない(**要確認**: 管理画面の Database → Backups)。
- **写真は、有料プランの自動バックアップにも入らない。** DB にあるのは写真の一覧だけで、消した写真は DB を戻しても戻らない。
- `main` へのマージで `schema.sql` が、所有者の承認(#710)の後に本番へ適用される。適用で消えた列・行を戻す方法は、書き出しから戻すことだけ。
- 端末の中の控え(あさ・よるは IndexedDB、かざる・ゆめは一覧の控え)は、バックアップの代わりにならない(同期で、クラウドから消えた記録は端末からも消える)。
- 書き出したファイルには、子どもと家族の記録・メールアドレス・ログインの情報が入る。**このリポジトリは公開なので、リポジトリ・Actions の成果物・Issue に置かない。**
  オーナーの PC と、暗号化した外付けディスクなどに置き、作業用のコピーは終わったら消す。

## いつ書き出すか

- 月に1回([保守のチェックリスト](MAINTENANCE_CHECKLIST.md))
- 次の変更を `main` へマージする**前**: 表・列・行を消す/改名する/型を変える変更、データを書き換える `update` を含む `schema.sql` の変更、SQL Editor での手作業

## 1. 書き出す

必要なもの: Docker(Supabase CLI が `pg_dump` を動かすのに使う)、`psql`、Node。
接続文字列は、管理画面の Connect → **Session pooler**。履歴に残さないよう `read -rs` で入れる。

```bash
read -rs SRC_DB_URL && export SRC_DB_URL     # 貼り付けて Enter(画面には出ない)
umask 077                                    # 自分だけが読めるファイルにする
OUT=~/note-backup/$(date +%Y%m%d-%H%M) && mkdir -p "$OUT" && cd "$OUT"
npx supabase db dump --remote="$SRC_DB_URL" -f roles.sql --role-only
npx supabase db dump --remote="$SRC_DB_URL" -f schema.sql
npx supabase db dump --remote="$SRC_DB_URL" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
npx supabase db dump --remote="$SRC_DB_URL" -f public-data.sql --use-copy --data-only --schema public
```

上の3つは公式の手順([Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore))で、プロジェクトごと作り直すとき(下の 3)に使う。
最後の `public-data.sql` は、手元で中身を確かめ、消えた行だけを戻すとき(下の 2)に使う。

写真は、バケットごとに書き出す(先に `npx supabase login` と `npx supabase link <PROJECT_REF>`)。
**`--remote` を付けないと、本番ではなく手元の環境が対象になる。** エラーが出たバケットは、あとで1つずつやり直す。

```bash
for b in child-avatars evening-photos sakuhin-works yume-photos gohan-photos kaden-photos osake-labels tabi-photos; do
  npx supabase storage cp -r "ss:///$b" "./photos/$b" --remote --experimental
done
```

書き出したら、その場で確かめる。**ファイルがあるだけでは、バックアップとして数えない。**

```bash
ls -l                                                    # 0 バイトのファイルが無いこと
grep -c '^COPY "public"' public-data.sql                 # 表の数だけ COPY があること
tail -1 public-data.sql                                  # RESET ALL; で終わる(途中で切れていない)こと
```

続けて、下の 2-1 で手元の DB に読み込めることを確かめる。

## 2. 消えた・壊れた行だけを戻す(いちばん起きやすい)

誤って消した、`schema.sql` の間違いで書き換わった、など。プロジェクトは生きているので、**全体を巻き戻さない**(その後に家族が書いた記録まで消えるため)。

1. **先に、今の状態を書き出す**(上の 1)。戻す作業を間違えたときの戻り先になる。
2. 原因を止める(該当の PR を revert する、など)。

### 2-1. バックアップを手元の DB に読み込む

リポジトリのルートで行う。`CHECK_DB_URL` は**手元の空の Postgres**(本番の接続文字列を入れない)。`BACKUP` は書き出した場所。

```bash
export CHECK_DB_URL=postgresql://postgres:postgres@127.0.0.1:55439/postgres
# docker run -d --rm --name note-restore-check -e POSTGRES_PASSWORD=postgres -p 55439:5432 postgres:17   # 手元に無いとき
psql "$CHECK_DB_URL" -q -v ON_ERROR_STOP=1 -f supabase/ci/supabase-stub.sql -f supabase/schema.sql
for a in yoru sakuhin yume gohan ie kaden osake eiga tabi; do
  psql "$CHECK_DB_URL" -q -v ON_ERROR_STOP=1 -f "apps/$a/supabase/schema.sql" || break
done
psql "$CHECK_DB_URL" -q -v ON_ERROR_STOP=1 --single-transaction -f "$BACKUP/public-data.sql"
psql "$CHECK_DB_URL" -c "select count(*) from groups" -c "select count(*) from children" -c "select count(*) from records" -c "select count(*) from evening_records"
```

手元の Postgres は、本番と同じか新しいメジャー版にする(本番の版は `select version()`。古いと読み込みに失敗しうる)。
列が合わずに失敗したら、書き出した日の `schema.sql` を使う(`git log -- supabase/schema.sql` で探し、`git worktree add` で別の場所に出す)。

### 2-2. 足りない行だけを足す

表ごとに、**親の表から順に**行う(`groups` → `group_members` → `children` → 記録 → 記録につく表)。
`TARGET_DB_URL` は戻す先。最初は最後の行を `rollback;` のままにして件数を見て、正しければ `commit;` に変えてもう一度流す。

```bash
T=children        # 戻す表
psql "$CHECK_DB_URL" -v ON_ERROR_STOP=1 -c "\copy (select * from $T) to '$BACKUP/$T.csv' csv header"
COLS=$(head -1 "$BACKUP/$T.csv")
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 <<SQL
begin;
create temp table backup_rows (like $T) on commit drop;
\copy backup_rows ($COLS) from '$BACKUP/$T.csv' csv header
-- 今も残っている行はそのまま(on conflict do nothing)。足りない行だけが入る。
insert into $T ($COLS) select $COLS from backup_rows on conflict do nothing;
rollback;
SQL
```

`INSERT 0 N` の N が、足される行の数。次の点に注意する。

- **本人が消した行も戻ってしまう。** 戻してよい行かどうかを確かめ、必要なら `select ... from backup_rows where ...` で絞る。退会した人の行は、`auth.users` に相手がいないので外部キーの違反で止まる(絞って外す)。
- **子どもを消すと、記録の `child_id` は空になる**(`on delete set null`)。行は残っているので、上の方法では戻らない。子どもを戻したあとで、次を流す(表は `records`・`evening_records` など)。

  ```sql
  -- backup_rows に、その表のバックアップを読み込んだあとで(上と同じ begin 〜 rollback の中で)
  update records r set child_id = b.child_id
  from backup_rows b
  where b.id = r.id and r.child_id is null and b.child_id is not null
    and exists (select 1 from children c where c.id = b.child_id);
  ```
- 書き換わってしまった行も、同じ形の `update` で、列を決めて戻す。
- 入れると動くトリガー(通知・件数の上限)がある。通知のトリガーを登録している表(`supabase/*-notify-trigger.sql`・`apps/yoru/supabase/*-notify-trigger.sql`)は、戻す行の分だけ家族へ通知が飛びうるので、
  `begin;` の直後に `alter table <表> disable trigger user;`、最後に `enable trigger user;` を入れる。
- 消えた写真は、書き出した写真を同じパスへアップロードする(`npx supabase storage cp <ファイル> ss:///<バケット>/<パス> --remote --experimental`)。

## 3. プロジェクトごと失った

新しい Supabase プロジェクトを作り、公式の手順
([Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore))で `roles.sql` → `schema.sql` → `data.sql` を戻す。
`data.sql` にはログインの利用者(`auth.users`)も入るので、記録の持ち主は変わらない。DB のほかに、次は**手で作り直す**。

| 戻らないもの | 作り直し方 |
|---|---|
| 写真の実体 | 書き出した写真を、バケットごとにアップロードする |
| Edge Function と Secret | [push-notifications-setup.md](../apps/asa/docs/push-notifications-setup.md)、[よるノートの同じ文書](../apps/yoru/docs/push-notifications-setup.md) |
| cron・通知のトリガー | `supabase/cron-*.sql`・`*-notify-trigger.sql`(同じ文書の手順) |
| Storage のポリシー・`auth` への設定 | 各 `schema.sql` をもう一度流す(`scripts/db/apply-schemas.sh`) |
| ログインの設定(Redirect URLs・メール) | [NEW_APP.md](NEW_APP.md) と [MONOREPO.md](MONOREPO.md) の URL の表 |
| 接続先 | 全アプリの Vercel の環境変数(URL・公開キー)と、Actions の Secret `SUPABASE_DB_URL` |

## 確かめた範囲(2026-12-31)

| 手順 | 状態 |
|---|---|
| 1 の `db dump` のコマンドと引数 | CLI 3.8.0 の `--help` と `--dry-run` で確認。**本番への実行はしていない** |
| 1 の写真の書き出し | 引数を `--help` で確認しただけ。**実行していない** |
| 2-1・2-2(読み込み・足りない行の追加・`child_id` の戻し) | 手元の PostgreSQL 16 と架空のデータで、最後まで実行して確認(書き出しは CLI の `--dry-run` が出す `pg_dump` を使用)。Supabase の本物のプロジェクトでは**未確認** |
| 3 | 公式の文書を読んだだけ。**未確認** |

## 実施記録

書き出した日・復旧の練習をした日を残す(ファイルの置き場所や中身は書かない)。

| 日付 | したこと | 結果・気づいたこと |
|---|---|---|
| (まだ無い) | | |
