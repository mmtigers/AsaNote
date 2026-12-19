-- パートナーへの「コメントしました」Push通知: record_commentsのトリガーのセットアップ。
--
-- partner-notify-trigger.sqlと同じく、プロジェクト固有の値(URL・合言葉)を埋め込むため main へのマージでは自動適用されない
-- (db-deploy-production.ymlはschema.sqlのみ対象)。SupabaseのSQL Editorで手動で1回実行すること。
-- 手順の全体像は docs/push-notifications-setup.md を参照。
--
-- 実行前に、下記の3つを実際の値へ置き換えること(置き換えた実値はリポジトリに残さない):
--   1. <PROJECT_REF>        : SupabaseプロジェクトのRef ID
--   2. <ANON_KEY>           : プロジェクト設定 > API の anon キー(legacy。公開してよい鍵)。Supabase の入口の JWT 検証を
--      通すためだけに送る(関数は、この値との一致を確かめない)。RLS を素通りできる service_role キーは
--      関数の本文に残さない(DB のダンプや SQL Editor の履歴から漏れたときの影響を小さくするため)
--   3. <NOTIFY_SECRET>      : `supabase secrets set PARTNER_NOTIFY_SECRET=...` で関数側に設定した合言葉と同じ値
--      (partner-notify-trigger.sql と同じ値。関数 notify-comment も notify-partner と同じ PARTNER_NOTIFY_SECRET を使う)
--
-- 発火条件は「コメントが新規にできた時(INSERT)」だけ。コメントの編集(UPDATE)・削除では発火しない。

create extension if not exists pg_net;

create or replace function notify_partner_on_new_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 通知の失敗(pg_net側の問題など)でコメントの保存自体を巻き戻さない。
  begin
    perform net.http_post(
      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/notify-comment',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer <ANON_KEY>',
        'x-notify-secret', '<NOTIFY_SECRET>'
      ),
      body := jsonb_build_object('user_id', new.user_id, 'record_id', new.record_id)
    );
  exception when others then
    raise warning 'notify_partner_on_new_comment failed: %', sqlerrm;
  end;
  return new;
end;
$$;

-- トリガー専用の関数。anon / authenticated などから直接呼べる状態にしない(#496。ルートの supabase/schema.sql も、
-- 作られていれば同じく外す)。トリガーとしての実行には、記録した人の実行権は要らない。
revoke all on function notify_partner_on_new_comment() from public, anon, authenticated;

drop trigger if exists trg_notify_partner_on_comment_insert on record_comments;
create trigger trg_notify_partner_on_comment_insert
  after insert on record_comments
  for each row
  execute function notify_partner_on_new_comment();
