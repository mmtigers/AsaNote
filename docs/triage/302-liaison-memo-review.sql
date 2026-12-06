-- #302: 連絡メモの下書きを、3〜4週使ったあとに見直すためのクエリ(読み取り専用。select のみ)。
-- 本番の SQL Editor で、オーナーが実行する(変更・削除はしない。実行前に、接続先が本番のプロジェクトであることを確かめる)。
--
-- 見たいこと(#302):
--   A. 下書きを「送った」文面と、どれだけ直したか(直した割合・長さの差) → SYSTEM_PROMPT・文字数の既定に反映する
--   B. 作り直し・失敗の多さ                                             → 指示の質、関数の安定性
--   C. モデル別の様子(opus と haiku を切り替えたあとの比較)               → 費用を下げてよいかの判断
--   D. 実際の文面の読み比べ(5。本文が出る)                              → 直した傾向(長さ・言い回し・話題の選び方)
--
-- 注意:
--   - 1〜4 は件数・長さだけで、本文は出ない。5 は子どもの様子が入った本文が出るので、画面を人に見せない・
--     結果を Issue・チャット・ファイルに貼らない(傾向だけを、自分の言葉で書く)。
--   - 「直した」の基準: draft_text(AI の下書き)と final_text(「送った」ときの本文)が違う、を直したとみなす。
--     編集は edited_text に自動保存され、「送った」でその時点の本文が final_text に入る(apps/yoru/docs/liaison-memo.md §7)。
--   - 数が少ないうちは(週に数件)、割合はぶれる。件数(n)も見て判断する。
--   - 費用の実額は、Claude Console の Usage で確かめる(このクエリでは出ない)。目安は1回 7〜8円(opus。#302)。
--
-- 切り替えと比較の手順(haiku を試す場合):
--   1) supabase secrets set LIAISON_MEMO_MODEL=claude-haiku-5-5 --project-ref <PROJECT_REF>(関数のデプロイし直しは不要)
--   2) 数週、同じようにためる。下書きを作ったモデルは liaison_memos.model に残る(下の 3 でモデル別に比べる)
--   3) 同じ週に2つのモデルを並べて作る機能は無い。比べるのは「切り替える前の週」と「あとの週」。
--      週による差(行事など)が混ざるので、件数を見て、あとで読み比べる(5)。

-- 1. 概要(モデル別。生成できた下書きだけ)
select
  coalesce(model, '(不明)')                                                as model,
  count(*)                                                                 as n_generated,
  count(*) filter (where sent_at is not null)                             as n_sent,
  count(*) filter (where sent_at is not null and final_text <> draft_text) as n_sent_edited,
  round(100.0 * count(*) filter (where sent_at is not null and final_text <> draft_text)
        / nullif(count(*) filter (where sent_at is not null), 0), 1)       as pct_edited_among_sent,
  round(avg(char_length(draft_text)), 1)                                   as avg_draft_chars,
  round(avg(char_length(final_text)) filter (where sent_at is not null), 1) as avg_final_chars
from liaison_memos
where status = 'generated'
group by 1
order by 1;

-- 2. 長さの差(「送った」ものだけ。子どもごと)。
--    avg_delta が負なら、いつも短く直している(→ 文字数の既定を下げる)。正なら、いつも足している(→ 上げる)。
select
  c.name                                                                   as child,
  s.target_chars                                                           as target_chars,
  count(*)                                                                 as n_sent,
  round(avg(char_length(m.draft_text)), 1)                                 as avg_draft_chars,
  round(avg(char_length(m.final_text)), 1)                                 as avg_final_chars,
  round(avg(char_length(m.final_text) - char_length(m.draft_text)), 1)     as avg_delta,
  round(avg(char_length(m.final_text) - char_length(m.draft_text)) filter (where m.final_text <> m.draft_text), 1) as avg_delta_when_edited
from liaison_memos m
join children c on c.id = m.child_id
left join liaison_memo_settings s on s.child_id = m.child_id
where m.status = 'generated' and m.sent_at is not null
group by c.name, s.target_chars
order by c.name;

-- 3. 週ごとの様子(新しい順。モデルの切り替えの前後を見るため)
select
  m.due_date,
  coalesce(m.model, '(不明)')                                              as model,
  count(*)                                                                 as n,
  count(*) filter (where m.status = 'failed')                              as n_failed,
  count(*) filter (where m.status = 'no_records')                          as n_no_records,
  count(*) filter (where m.sent_at is not null)                            as n_sent,
  count(*) filter (where m.sent_at is not null and m.final_text <> m.draft_text) as n_sent_edited,
  round(avg(m.regenerate_count), 2)                                        as avg_regenerated
from liaison_memos m
group by m.due_date, 2
order by m.due_date desc, 2
limit 30;

-- 4. 作り直しと失敗(上限は作り直し3回。error は200字まで。本文は出ない)
select
  regenerate_count,
  count(*)                                                                 as n,
  count(*) filter (where status = 'failed')                                as n_failed
from liaison_memos
group by regenerate_count
order by regenerate_count;

select due_date, status, left(error, 80) as error, attempts, model
from liaison_memos
where status = 'failed'
order by due_date desc
limit 10;

-- 5. 読み比べ(本文が出る。機微な内容なので、画面を人に見せない・結果を貼らない)
--    下書きと、「送った」文面を、新しい順に並べる。直した箇所(長さ・言い回し・話題の選び方)を、目で見て探す。
--    スタッフへの連絡事項(contact_*)は、伝えることがある週だけ入る。
select
  m.due_date,
  c.name                                                                   as child,
  coalesce(m.model, '(不明)')                                              as model,
  m.draft_text,
  m.final_text,
  m.final_text <> m.draft_text                                             as edited,
  m.contact_draft_text,
  m.contact_edited_text
from liaison_memos m
join children c on c.id = m.child_id
where m.status = 'generated' and m.sent_at is not null
order by m.due_date desc, c.name
limit 20;
