# 写真の実体の後片づけ(Issue #492)

写真の行(子どもの顔写真・各アプリの記録の写真)が消えても、Storage のファイルは消えない。端末からは**自分のフォルダの
ファイルしか消せない**ので、家族が付けた写真・家族が登録した顔写真は残る。親の行の削除による連鎖(お酒を消すと記録も
消える、かでんノートの「ぜんぶ消す」で家ごと消える、など)では、端末はどの写真が消えたかも知らない。

そこで、サーバーで消す。

1. 写真の行が消えると(直接の削除でも、連鎖でも)、またはパスが差し替えられると、DB のトリガー
   `storage_cleanup_enqueue`(ルートの `supabase/schema.sql`)が、「消す予定」の表 `storage_cleanup_queue` に
   バケットとパスを書く。
2. pg_cron が毎時、Edge Function `cleanup-storage`(service role)を呼ぶ。関数は、予定に入って**1時間たった**ものを
   500 件まで読み、そのパスを使う行が**もう無いことを確かめてから** Storage API で消し、消せたものを予定から外す。

この方式は、端末の処理(行を先に消して、自分の写真を消す。#492 の前半)をそのまま残し、取りこぼしだけをサーバーで拾う。
端末がすでに消したファイルは、もう無いファイルとして扱われる(Storage API は、無いパスを指定しても失敗にしない)。

## 対象

| バケット | パスを持つ表・列 | どこで定義 |
| --- | --- | --- |
| `child-avatars` | `children.avatar_path` | ルートの `supabase/schema.sql` |
| `evening-photos` | `evening_photos.storage_path` | `apps/yoru/supabase/schema.sql` |
| `sakuhin-works` | `sakuhin_works.image_path`・`thumb_path`、`sakuhin_work_photos.image_path` | `apps/sakuhin/supabase/schema.sql` |
| `gohan-photos` | `gohan_shots.image_path`、`gohan_logs.photo_path` | `apps/gohan/supabase/schema.sql` |
| `yume-photos` | `yume_item_photos.image_path` | `apps/yume/supabase/schema.sql` |
| `kaden-photos` | `kaden_event_photos.path` | `apps/kaden/supabase/schema.sql` |
| `osake-labels` | `osake_tastings.photo_path` | `apps/osake/supabase/schema.sql` |
| `tabi-photos` | `tabi_visit_photos.path` | `apps/tabi/supabase/schema.sql` |

おやノート(`apps/oya`)は別のプロジェクト(別の本番DB)なので対象外。

- トリガーは、表ごとに `after update of <パスの列> or delete`。削除では消えた行のパスを、更新では値が変わった列の古いパスを登録する
  (いまパスを更新できるのは `children.avatar_path` と `osake_tastings.photo_path` だけ。ほかは、将来の変更に備えて同じ形にしてある)。
- Edge Function が「まだ使われているか」を確かめる表・列は、`supabase/functions/_shared/storageCleanupHandler.ts` の
  `STORAGE_REFERENCES`。トリガーとの一致は `apps/asa/src/lib/storageCleanupTriggers.test.ts` が見る。
- **新しいバケットを足したら**、写真の表にトリガーを置き、`STORAGE_REFERENCES` に足し、関数を再デプロイする(`docs/NEW_APP.md`「4. DB」)。
- 退会(`delete-account`)は、これまでどおり、その場で写真を消してからアカウントを消す。連鎖で消えた行は予定に入るが、
  ファイルはもう無いので、後片づけは何もしない(二重に消しても困らない)。

## 競合への考え方

- **ほかの端末がまだ表示している**: 消えた記録を、ほかの端末がまだ持っていて写真を表示しているかもしれない。すぐには消さず、
  予定に入って1時間(写真の署名付き URL の期限と同じ)たってから消す。それまでに、ほかの端末も同期で記録が消える。
- **同じパスの行が後から作られた**: 消す直前に、そのパスを使う行が無いかを確かめ、あればファイルは消さずに予定からだけ外す
  (その行がまた消えれば、トリガーがもう一度登録する)。同じパスがもう一度登録されたときは、登録の時刻を新しくする(1時間を数え直す)。
  確かめてから消すまでの、ごく短い間に同じパスの行が作られる場合は防げない。パスには写真ごとの id が入るので、同じパスの行が
  作られるのは、消した記録を端末が送り直したときだけで、1時間たってからそれが起きることは、ほぼ無い。
- **重なって動いた**: 同じ予定を2回消しても、2回目は何もしない。
- **失敗**: 確かめる・消す・予定から外すのどれかに失敗したら、予定に残して失敗の回数を1つ増やす(次の回に、後回しにして試す)。
  10回失敗したものは、自動では試さない(下の「調べ方」)。
- 行の削除そのものは止めない(トリガーは予定の表へ1行入れるだけ)。

## 権限

- `storage_cleanup_queue` は RLS を有効にしてポリシーを置かず、`anon`・`authenticated` の表の権限も外してある(読めない・書けない。
  サーバー専用)。`service_role`(Edge Function)だけが読み書きする。
- `storage_cleanup_enqueue()` は `security definer`・`search_path` 固定で、`anon`・`authenticated` からは実行できない
  (トリガーとしての実行には、呼んだ人の実行権は要らない)。権限のテストは各アプリの `supabase/tests/rls.test.sql`。

## 本番での設定(オーナーの手作業)

schema.sql(表・トリガー)は `main` へのマージで本番DBへ自動適用される。**Edge Function と cron は自動では反映されない**。
順番は、①マージ(schema の適用)→ ②関数のデプロイ → ③cron の登録。①だけの間は、予定の表に行がたまるだけで、困ることは無い
(②③の後に、たまった分から順に消える)。

1. `db-deploy-production.yml` が成功した(schema が本番へ適用された)ことを確かめる。
   確認: `select count(*) from storage_cleanup_queue;`(表があれば数が返る)
2. 合言葉 `CRON_SECRET` は、リマインド(`send-reminders`)と共通(関数をまたいで同じ secrets を使う)。すでに設定してあれば、何もしない。
   まだなら `apps/asa/docs/push-notifications-setup.md` の「4.」と同じく `npx supabase secrets set CRON_SECRET=<16文字以上>` で設定する。
3. 関数をデプロイする(リポジトリのルートで。**先に `git checkout main && git pull` で最新にしてから**):

   ```bash
   npx supabase functions deploy cleanup-storage --project-ref <PROJECT_REF>
   ```

   `<PROJECT_REF>` は、`<>` ごと本番のプロジェクトの ID に置き換える(`delete-account` と同じ。`apps/asa/docs/push-notifications-setup.md`「退会」)。
4. 動作確認: 先に、下の「調べ方」の1つめの SQL で、消す予定の件数を見る。この動作確認の呼び出しでも、登録後の定期実行と同じく
   写真が実際に消え、元に戻せないので、想定より多ければ、呼び出しも登録もせずに原因を調べる。よければ、`https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-storage` に `Authorization: Bearer <anon key>` と
   `x-cron-secret: <CRON_SECRET>` を付けて POST すると、件数が返る(例: `{"checked":0,"removed":0,"inUse":0,"failed":0,"unknownBucket":0}`)。
   合言葉が違えば `401`、`CRON_SECRET` が未設定なら `500`。
5. Supabase の SQL Editor で `supabase/cron-cleanup-storage.sql` を開き、`<PROJECT_REF>`・`<ANON_KEY>`・`<CRON_SECRET>` を
   実際の値に置き換えて実行する(毎時20分。冪等。置き換えた実値はリポジトリに残さない。実行後はタブを保存せずに閉じる)。
6. 登録の確認: `select jobname, schedule, active from cron.job where jobname = 'cleanup-storage';`
7. 次の毎時20分のあとに、呼び出しの結果を見る(応答の記録は6時間ほどで消える):

   ```sql
   select status_code, content, error_msg, created
   from net._http_response
   where extract(minute from created) in (20, 21)
   order by created desc limit 10;
   ```

   毎分動く `send-reminders` の応答も混ざるので、`{"checked":…,"removed":…}` の行を探す(直近の数件だけを見ると、数分で
   押し出されて見つからない)。`200` で `"failed":0`・`"unknownBucket":0` なら動いている。`401` は合言葉の違い、`500` は
   `content` に原因が出る。

止めるとき: `select cron.unschedule('cleanup-storage');`(予定の表には行がたまるだけで、写真の行の削除は止まらない)。

関数のコード(`supabase/functions/cleanup-storage/`・`_shared/storageCleanupHandler.ts`)を変えたら、再デプロイするまで本番には反映されない。

## 調べ方

```sql
-- たまっている数と、いちばん古いもの(バケットごと)
select bucket, count(*), min(created_at), max(attempts) from storage_cleanup_queue group by bucket;
-- 10回失敗して、自動では試さなくなったもの
select bucket, count(*) from storage_cleanup_queue where attempts >= 10 group by bucket;
```

失敗が続くときは、Edge Functions の Logs を見る(ログには件数とバケット・段階だけを出し、パスは出さない)。原因を直したら、
`update storage_cleanup_queue set attempts = 0 where attempts >= 10;` で、もう一度自動で試させる。

## これまでに残ったファイル(一度きりの掃除。実装していない)

この仕組みより前に消えた行の写真は、予定の表に入っていないので、自動では消えない。やるなら、次の手順で一度だけ行う
(本番のデータに触れるので、オーナーが内容を確かめてから行う)。

1. バケットごとに、どの行からも使われていないファイルを数える(SQL Editor で読むだけ)。例(お酒ノート):

   ```sql
   select count(*) from storage.objects o
   where o.bucket_id = 'osake-labels'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from osake_tastings t where t.photo_path = o.name);
   ```

   ほかのバケットは、上の「対象」の表・列に置き換える(`sakuhin-works`・`gohan-photos` は、その行のすべての列で確かめる)。
   `created_at` で新しいものを外すのは、端末が写真を送ってから行を作るまでの間のファイル(まだ行が無い)を消さないため。
2. 数と中身(フォルダの持ち主・日付)が想定どおりなら、同じ条件のパスを予定の表に入れる。予定に入れるだけで、消すのは
   `cleanup-storage` が行う(1時間後・行が無いことを確かめてから・失敗は残す)。Storage の削除は SQL ではできない
   (Supabase は `storage.objects` の直接の削除を拒む)。

   ```sql
   insert into storage_cleanup_queue (bucket, path)
   select o.bucket_id, o.name from storage.objects o
   where o.bucket_id = 'osake-labels'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from osake_tastings t where t.photo_path = o.name)
   on conflict (bucket, path) do nothing;
   ```

3. 1回の実行で 500 件ずつ消えるので、件数が多ければ数時間かかる。上の「調べ方」で減っていくことを確かめる。
