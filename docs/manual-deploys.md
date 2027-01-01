# 手で反映するものの、本番の版

最終更新: 2027-01-01(#702)。Edge Function・cron・trigger は、`main` へマージしても**本番には反映されない**。
いま本番にあるのがどの版かを、この表に残す。**反映したら、その日のうちに、同じ行の「反映した日」と「反映したコミット」を直す。**

- 「反映したコミット」が `不明` のものは、記録が無い(推測で埋めない)。次に反映したときから書く。
- 書いてよいのは、日付・コミット・結果だけ。合言葉・鍵・プロジェクトの ID は書かない(公開リポジトリのため)。

## 反映するとき

1. `git checkout main && git pull` のあと、`git rev-parse --short HEAD` の値を控える。
2. 下の表の「手順」の文書どおりに反映し、動作確認までする。
3. 表を直して PR にする。Issue で追っているものは、そこにも書く。

## 差があるか調べる

反映したコミットのあとに `main` で変わったものがあれば、1行以上出る(出なければ同じ版)。

```bash
git fetch origin main
# Edge Function は、共通の処理(_shared)も一緒に見る
git log --oneline <反映したコミット>..origin/main -- supabase/functions/<関数> supabase/functions/_shared
# cron・trigger
git log --oneline <反映したコミット>..origin/main -- supabase/<ファイル>.sql
```

`_shared` は、その関数が使っていない処理の変更でも出る。迷ったら反映し直す(同じものを何度反映してもよい)。

## Edge Function

| 関数 | `main` で最後に変わったコミット(2027-01-01 の時点。`_shared` を含む) | 反映した日 | 反映したコミット | 手順 |
|---|---|---|---|---|
| `apps/yoru/supabase/functions/generate-liaison-memos` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/functions/notify-evening-comment` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/functions/notify-evening-partner` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/functions/send-evening-reminders` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `supabase/functions/cleanup-storage` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [storage-cleanup.md](storage-cleanup.md) |
| `supabase/functions/delete-account` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/functions/notify-comment` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/functions/notify-partner` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/functions/send-reminders` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/functions/session-handoff` | `0bb5a9e`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |

## cron・trigger(SQL Editor で実行するもの)

| ファイル | `main` で最後に変わったコミット(2027-01-01 の時点) | 反映した日 | 反映したコミット | 手順 |
|---|---|---|---|---|
| `apps/yoru/supabase/cron-evening-reminders.sql` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/cron-liaison-memos.sql` | `73c185f`(2026-12-17) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/evening-comment-notify-trigger.sql` | `f6c0e45`(2026-12-19) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `apps/yoru/supabase/evening-partner-notify-trigger.sql` | `f6c0e45`(2026-12-19) | 不明 | 不明 | [よるノートの手順](../apps/yoru/docs/push-notifications-setup.md) |
| `supabase/comment-notify-trigger.sql` | `f6c0e45`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/cron-cleanup-groups.sql` | `73c185f`(2026-12-17) | 不明 | 不明 | [group-cleanup.md](group-cleanup.md) |
| `supabase/cron-cleanup-logs.sql` | `73c185f`(2026-12-17) | 不明 | 不明 | [log-retention.md](log-retention.md) |
| `supabase/cron-cleanup-storage.sql` | `d929140`(2026-12-19) | 不明 | 不明 | [storage-cleanup.md](storage-cleanup.md) |
| `supabase/cron-reminders.sql` | `73c185f`(2026-12-17) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |
| `supabase/partner-notify-trigger.sql` | `f6c0e45`(2026-12-19) | 不明 | 不明 | [あさノートの手順](../apps/asa/docs/push-notifications-setup.md) |

`cron-cleanup-storage.sql` は、本番に未登録として #672 で追っている(登録したら、この表も直す)。
自動で反映される `schema.sql` は、ここには載せない(`db-deploy-production.yml` の実行の記録で分かる)。
