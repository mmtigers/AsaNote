# AsaNote 作業するAI向けの指示書

どのAIで作業しても、このファイルが正本。`CLAUDE.md` はこれを読み込み、Claude Code だけの補足を足したもの。ルールはここに書く。

**最初に [docs/README.md](docs/README.md)(読む順番・どの文書が正か)と [docs/MAINTENANCE_CHECKLIST.md](docs/MAINTENANCE_CHECKLIST.md)(変更の前後にすること)を読む。**
`apps/<app>/` を触る前に、そこに `AGENTS.md` があれば、それも読む。

## このリポジトリのルール

- 検証: `bash devx/skills/verify-handoff/verify.sh --keep-going`。手順は `.claude/verify.steps` に定義(CI の `_app-ci.yml` / `ci-core.yml` と同じ順。**CI を変えたらここも更新**)。結果は `.claude/handoff/latest.md`(gitignore)。
- 変更前に `docs/MONOREPO.md` と `.github/pull_request_template.md` を読む。ユーザーに見える変更(`src/app|components|lib|constants|public`、そのアプリから届く `packages/core/src`)は 各アプリの `src/data/releases.ts`(`apps/<app>/` 配下)と version(`package.json` / `package-lock.json`)の更新が必要(`scripts/check-release-notes.mjs` が CI で強制)。載せない変更は `[skip release-note]`。
- 不具合を直すときは、同型のコードが**もう一方のアプリ**(あさノート ⇄ よるノート)にないか、`apps` と `packages` 全体を検索して、同じ PR で確かめる(`docs/MONOREPO.md` の「同型コードの横展開」)。「そのアプリでは症状が出ていない」は根拠にならない。
- `supabase/schema.sql` の変更は `main` へのマージで**本番 DB に自動適用**される(適用の直前に、所有者が GitHub の画面で承認する。**AIは承認しない**。#710。戻す仕組みは無い。消す・改名・型の変更の前に `docs/backup-restore.md`)。変更時は `npm run db:types` も(`packages/core`(共通表の型 `src/platform/db/shared.types.ts`。core の platform/db/ が使う)と `apps/asa` と、共通表を使う `apps/yoru`・`apps/sakuhin`・`apps/yume`・`apps/gohan`・`apps/ie`・`apps/kaden`・`apps/osake`・`apps/eiga`・`apps/tabi`。どれも共通表の正をそのまま適用して型を作るので、手書きのスタブはない)。Edge Function / cron は手動デプロイ(`apps/asa/docs/push-notifications-setup.md`)。
- 完了報告に書くこと: 変えたこと / 影響するアプリ / 流した検証と結果 / **確かめていないこと** / 手で反映するもの。
- `verify.steps` の対象は `packages/core`・`apps/asa`・`apps/yoru`・`apps/oya`・`apps/sakuhin`・`apps/yume`・`apps/kaden`・`apps/gohan`・`apps/ie`・`apps/osake`・`apps/eiga`・`apps/tabi`(`--only apps/yoru` で絞れる)。E2E(Playwright)と、DB 接続が要る `apps/asa`(共通表の正)・`apps/yoru`・`apps/oya`・`apps/sakuhin`・`apps/yume`・`apps/gohan`・`apps/ie`・`apps/kaden`・`apps/osake`・`apps/eiga`・`apps/tabi` の `test:db` は含めない(CI で実行)。
- PR の進め方: 作業が終わったら push して PR を作る(ドラフトで作り、`verify.sh` が通ったら **ready にする**)。CI(必須チェック)がすべて通り、コンフリクトとレビューの指摘が無ければ、**Claude が通常のマージ(merge commit)でマージする**。Claude 以外のAIは、所有者が認めるまで自分でマージせず、確認を取る。GitHub の自動マージは、リポジトリの設定で許可されていないため使わない。定期タスクはドラフト PR までで止め、マージしない(`docs/routines.md`)。次の場合は、マージせずにユーザーに確認する:
  - `supabase/schema.sql`・各アプリの `schema.sql`・Edge Function・cron / trigger の変更を含む(マージで本番 DB に自動適用されるため。コメントだけの変更でも確認する)
  - `.github/workflows` と、ブランチ保護・必須チェックに関わる設定の変更を含む
  - CI を一度再実行しても落ちる、またはレビューで未解決の指摘が残っている
  - Vercel の失敗が、無料枠の上限(`api-deployments-free-per-day`)など、コードと無関係なものなら、マージを止める理由にしない(PR にコメントで理由を残す)

<!-- 下の節は `next dev` が書き直す。このリポジトリのルールは、目印の外側(上)に書く。 -->

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## dev-hub(開発の管理)

動く場所・起動や反映や再開の手順・使うWebサービス・鍵の名前や置き場所を変えたら、[dev-hub の AsaNote の頁](https://github.com/mmtigers/dev-hub/blob/main/docs/repos/AsaNote.md) の更新案も、別の PR で出す(マージは所有者)。秘密の値は、どちらにも書かない。
