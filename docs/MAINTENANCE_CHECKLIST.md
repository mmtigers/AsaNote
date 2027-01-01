# 保守チェックリスト

最終更新: 2027-01-01(対象ブランチ `main`)。手順や CI を変えたら、同じ PR でここも直す。
CI が止めるものは書かない。書いてあるのは、人(または AI)が見ないと漏れるものだけ。

## 開発を始めるとき

- [ ] [docs/README.md](README.md) の順に読む
- [ ] `git status` が空か見る。知らない変更があれば、消さずに持ち主へ確認する
- [ ] 同じ話の open Issue がないか見る
- [ ] `npm ci` のあと、触るアプリのテストが通ることを先に確かめる(`npm test --workspace apps/<app>`)

## コードを変えるとき

- [ ] 同じ形のコードを `apps` と `packages` 全体で検索する([同型コードの横展開](MONOREPO.md))
- [ ] `packages/core` を変えたら、使っているアプリ全部のテストを流す
- [ ] 不具合は、先に失敗するテストを書く
- [ ] 複数の行をまとめて保存する処理は、途中で切れたときにどう残るかを考える(MONOREPO.md の #487)

**オフライン同期(`apps/asa`・`apps/yoru` の `src/lib/db/`)を変えるとき**は、次を全部守る。テストは `sync.test.ts`、よるノートは `sync.flow.test.ts`・`sync.failure.test.ts` も。反映・送信・削除の決まりは core の `cloudSync.ts`(`applyPulledRecords`・`pushPendingRecords`・`pushPendingDeletes`)。

- 未送信(`pending`)の記録を、上書きも削除もしない
- 端末で保存した瞬間と、送信・取り込みの途中が重なっても、新しい内容が残る(読むのと書くのを、同じ transaction の中で行う)
- 全ページを取り終える前に、「クラウドから消えた」と判断しない
- 同じものを2回送っても、増えない

## 機能を足すとき

- [ ] 要件と判断を、先に SPEC に書く
- [ ] ユーザーに見える変更は `releases.ts` と version を上げる
- [ ] 手で反映するもの(Edge Function・cron・trigger)があれば、PR に「いつ・誰が」を書く

## DB を変えるとき

**`main` へのマージのあと、所有者が GitHub の画面で承認すると、本番に適用される(#710。AIは承認しない)。戻す仕組みは無い。**

却下しても変更は残り、次の適用で流れる。やめるときは `schema.sql` を revert する([SPEC 8.2](../apps/asa/docs/SPEC.md))。

- [ ] 足すだけの変更にする(列は null 可か既定値つき)。2回流しても同じ結果になるように書く
- [ ] 列・行を消す/改名する/型を変えるなら、マージの前に [控えを取り](backup-restore.md)、ユーザーに確認する
- [ ] 古い版のアプリが端末に残っていても、保存できるか考える
- [ ] 型の作り直し(`npm run db:types --workspace apps/<app>`)と、権限のテスト(`npm run test:db --workspace apps/<app>`)。どちらも Docker が要る。無ければ CI の結果を見る

## PR を出すとき

- [ ] 検証: `bash devx/skills/verify-handoff/verify.sh --keep-going`
- [ ] PR のひな形を埋め、**確かめていないこと**と、影響するアプリを書く

## リリースのとき

- [ ] DB を変えたときは、マージのあと、Actions の `Deploy DB schema (production)`(おやノートは `(oyanote)`)を所有者が承認し、成功したか見る
- [ ] Vercel が成功したか見る
- [ ] 本番の画面を開き、記録を1件保存して、別の端末で見えるか確かめる
- [ ] 手で反映するものを行い、[manual-deploys.md](manual-deploys.md) の表に日とコミットを書く

## 毎月

- [ ] [共有の本番DBと写真の控え](backup-restore.md)を取り、手元で読み込めるか確かめ、実施記録に足す
- [ ] [おやノートの控え](../apps/oya/docs/backup.md)
- [ ] Supabase・Vercel・Actions の使用量と、Supabase の Advisors の警告
- [ ] Dependabot の PR と、open Issue

## 3か月ごと

- [ ] 復旧の練習([backup-restore.md](backup-restore.md) の 2 を手元で)
- [ ] 手で反映するもの(Edge Function・cron)が、`main` と同じ版か([調べ方](manual-deploys.md))
- [ ] [改善ロードマップ](IMPROVEMENT_ROADMAP.md)の見直し

## 半年ごと

- [ ] Next.js・Supabase・Node のサポート期限と、メジャー更新
- [ ] 期限のある鍵(Claude API のキーは 2027-12-31。#303)
- [ ] [AUDIT_REPORT.md](AUDIT_REPORT.md) の点数と未対応を見直す
