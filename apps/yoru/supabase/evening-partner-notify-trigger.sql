-- パートナーへの「今夜の記録を追加しました」Push通知: evening_records のトリガーのセットアップ。
--
-- cron-evening-reminders.sql と同様、プロジェクト固有の値(URL・合言葉)を埋め込むため main へのマージでは
-- 自動適用されない(schema.sql のみが対象)。SupabaseのSQL Editorで手動で1回実行すること。
-- 手順の全体像は docs/push-notifications-setup.md を参照。
--
-- 実行前に、下記の <PROJECT_REF>・<ANON_KEY>・<NOTIFY_SECRET> を実際の値へ置き換えること
-- (置き換えた実値はリポジトリに残さない)。
--   <ANON_KEY>         : anon キー(legacy)。Supabase の入口の JWT 検証を通すためだけに送る(service_role キーは使わない)
--   <NOTIFY_SECRET>    : `supabase secrets set EVENING_NOTIFY_SECRET=...` で設定した値と同じもの
--                        (あさノートの PARTNER_NOTIFY_SECRET・EVENING_CRON_SECRET とは別の値)
--
-- あさノートの partner-notify-trigger.sql(records 用)とは別名・別の表のトリガー。
-- 発火条件は「outcome入りの記録が新規にできた時」だけ:
--   - INSERT でoutcomeが入っている
--   - UPDATE でoutcomeがnullから値に変わった
-- 既にoutcomeがある記録の編集・同期の再送(upsert)では発火しない。

create extension if not exists pg_net;

create or replace function evening_notify_partner_on_new_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 通知の失敗(pg_net側の問題など)で記録の保存自体を巻き戻さない。
  begin
    perform net.http_post(
      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/notify-evening-partner',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer <ANON_KEY>',
        'x-notify-secret', '<NOTIFY_SECRET>'
      ),
      body := jsonb_build_object('user_id', new.user_id, 'record_id', new.id)
    );
  exception when others then
    raise warning 'evening_notify_partner_on_new_record failed: %', sqlerrm;
  end;
  return new;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない(#496。ルートの supabase/schema.sql も、
-- 作られていれば同じく外す)。トリガーとしての実行には、記録した人の実行権は要らない。
revoke all on function evening_notify_partner_on_new_record() from public, anon, authenticated;

drop trigger if exists trg_evening_notify_partner_on_insert on evening_records;
create trigger trg_evening_notify_partner_on_insert
  after insert on evening_records
  for each row
  when (new.outcome is not null)
  execute function evening_notify_partner_on_new_record();

drop trigger if exists trg_evening_notify_partner_on_outcome_set on evening_records;
create trigger trg_evening_notify_partner_on_outcome_set
  after update of outcome on evening_records
  for each row
  when (old.outcome is null and new.outcome is not null)
  execute function evening_notify_partner_on_new_record();
