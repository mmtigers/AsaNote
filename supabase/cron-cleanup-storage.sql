-- 写真の実体の後片づけ(#492)の定期実行: pg_cronのセットアップ。
--
-- schema.sqlと違い、これは main へのマージでは自動適用されない
-- (db-deploy-production.ymlはschema.sqlのみを対象にしている)。SupabaseのSQL Editorで
-- 手動で1回実行すること。手順の全体像は docs/storage-cleanup.md を参照。
--
-- 前提: schema.sql(表 storage_cleanup_queue とトリガー)が本番へ適用済みで、Edge Function cleanup-storage を
-- デプロイ済みであること。cron.schedule は schema.sql に入れていない(pg_cron の無い環境で schema.sql 全体が
-- 失敗しないように、また本番の定期ジョブを自動適用で書き換えないため)。
--
-- 登録しないと、消えた写真の行のファイルは Storage に残り、消す予定の表(storage_cleanup_queue)が増え続ける。
--
-- 実行前に、下記3箇所をプロジェクト固有の値へ置き換えること(cron-reminders.sql と同じ値):
--   1. <PROJECT_REF>                 : SupabaseプロジェクトのRef ID
--   2. <ANON_KEY>                    : プロジェクト設定 > API の anon キー(legacy。公開してよい鍵)。
--      Supabase の入口の JWT 検証を通すためだけに送る(関数は、この値との一致を確かめない)。RLS を素通り
--      できる service_role キーは cron の定義に残さない(漏れたときの影響を小さくするため)
--   3. <CRON_SECRET>                 : `supabase secrets set CRON_SECRET=...` で関数側に設定した合言葉と
--      同じ値(send-reminders と共通。16文字以上)。関数は、これと一致する呼び出しだけを受け付ける
--      (公開してはいけない値。SQL Editorから実行した後はこのファイルの実際の値を残さないこと)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 既存のジョブがあれば一旦消してから登録し直す(冪等に再実行できるように)。
select cron.unschedule('cleanup-storage') where exists (
  select 1 from cron.job where jobname = 'cleanup-storage'
);

-- 毎時20分に実行する(pg_cronはUTC。分は、毎分の send-reminders と重なっても困らないが、ほかの掃除と時刻をずらしてある)。
-- 関数は、消す予定に入ってから1時間たったものを、1回に500件まで消す(残りは次の回)。
select cron.schedule(
  'cleanup-storage',
  '20 * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-storage',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <ANON_KEY>',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
