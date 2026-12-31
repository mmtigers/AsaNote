# おやノートのバックアップ手順(下書き)

> 状態: **手順の案。まだ一度も実行していない**(本番プロジェクトを作った後、SPEC §13 の公開前チェック 5 で1回試し、
> 動いたコマンドだけを残す)。コマンドの細部(Supabase CLI の版による違いなど)は、実行して確かめること。

## 前提(SPEC §8・§13)

- Supabase は無料プランで、**自動のバックアップが無い**。記録・写真は削除しない方針なので、オーナーが月に1回、手動で書き出して手元に保管する。
- 書き出したファイルには、親の健康記録(服薬・体調・メモ)と孫の写真が入る。**公開リポジトリには置かない。GitHub Actions の成果物(artifact)にもしない**
  (公開リポジトリでは、誰でも取得できる場合がある)。保管先は、オーナー本人の PC と、暗号化した外付けディスク等。
- 書き出すもの: ① DB(記録・家族・写真の一覧・表示履歴) ② 写真のファイル(Storage の `grandchild-photos`)。
  Auth のユーザー(メールアドレス)は `auth` スキーマにあり、①に含めない(復元は、家族に再度ログインしてもらい、招待し直す)。

## ① DB の書き出し

`OYA_SUPABASE_DB_URL`(Session pooler の接続文字列)を、シェルの環境変数に入れて実行する(履歴・ファイルに残さない)。

```bash
# public スキーマだけ(おやノートの表はすべて oya_ で始まる)。サーバーと同じ版以上の pg_dump を使う。
pg_dump "$OYA_SUPABASE_DB_URL" --schema=public --no-owner --no-privileges \
  --file="oya-db-$(date +%Y%m%d).sql"
```

- 書き出した SQL は、読み取れることを確かめる(`grep -c "INSERT INTO\|COPY" oya-db-*.sql` で行が入っていること)。
- 共有の本番DBの手順([docs/backup-restore.md](../../../docs/backup-restore.md))は、手元の Postgres で読み込みと行の戻しまで試してある。おやノートでも同じ考え方で使える。
- 復元は、空のおやノート用プロジェクトへ `schema.sql` を適用してから、データだけを流し込む(`--data-only` で書き出しておく方法もある。初回の試験で決める)。

## ② 写真のファイルの書き出し

写真は `grandchild-photos/{family_id}/{photo_id}.jpg`。次のいずれか。

- Supabase CLI(要ログイン・プロジェクトの link): `supabase storage cp -r ss:///grandchild-photos ./oya-photos-YYYYMMDD --remote --experimental`(`--remote` が無いと、本番ではなく手元の環境が対象になる。CLI 3.8.0 の `--help` で確認。実行は未確認)
- 管理画面(Storage → grandchild-photos)から、フォルダごとにダウンロードする(枚数が少ないうちは、これで足りる)。

元の写真は、家族のスマホ・PC にも残っているはず(アップロードは端末で縮小した JPEG)。**元の写真を捨てない**のが、いちばん確実な控えになる。

## 書き出しの記録

実行した日と、保管した場所を、オーナーの手元(アプリのリポジトリの外)に記録する。月に1回、カレンダーに入れておく。
