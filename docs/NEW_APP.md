# 新しいアプリを足すときのチェックリスト(#366)

`apps/<name>/` を足すときの配線をまとめる。**各項目は、できるだけテストが漏れを止める**(`apps/asa/src/lib/newAppChecklist.test.ts`。
これが赤くなったら、下の該当項目が抜けている)。迷ったら、いちばん近い既存アプリ(共有DB: `ie` / `kaden` / `yume` / `sakuhin`、専用DB: `oya`)を複製して直す。

## 1. アプリの骨組み(`apps/<name>/`)

- [ ] `package.json`(`name`・`dev` / `build` / `lint` / `test` / `test:coverage` / `test:e2e`)、`tsconfig.json`(ルートの `tsconfig.base.json` を `extends`)、
      `eslint.config.mjs`(ルートの `eslint.base.mjs` を取り込み、`appBoundaries({ childRecord: true|false })` で依存の向きを縛る。子どもの記録を持つアプリだけ `true`)、`next.config.ts`、`vitest.config.mts`、`playwright.config.ts`、`README.md`。
- [ ] `next.config.ts` のセキュリティヘッダは、`@note/core/platform/csp` の `buildSecurityHeaders` を呼ぶ(自前で並べない)。
- [ ] 共通部品・共通ロジックは `@note/core` から使う(`docs/MONOREPO.md`「共通コードの方針」)。同じ版でそろえる依存は `workspaceDeps.test.ts` が見る(#367)。
- [ ] `src/data/releases.ts`(更新履歴)と、`package.json` / `package-lock.json` の version。ユーザーに見える変更のたびに必要(`scripts/check-release-notes.mjs` が CI で強制)。
- [ ] 端末内データのキー名の接頭辞はアプリごとに固有にし、`src/lib/appStorageKeys.test.ts` を置く。`src/app/globalsCss.test.ts` も置く(既存アプリのものを複製)。
- [ ] `package-lock.json`: ルートで `npm install` し、`packages["apps/<name>"]` ができていること。
- [ ] ルートの `README.md` の表に1行足す。共有の本番DBに表・写真のバケットを置くなら `docs/backup-restore.md` の `for` の並びにも足す(`apps/asa/src/lib/docsConsistency.test.ts` が見る)。
- [ ] 「ほかのノート」に出すなら、`packages/core/src/platform/noteApps.ts` に足し(URL は公開後)、`layout.tsx` に `<InstallBridge appId="<name>" />` を置く(まとめてインストール。`docs/MONOREPO.md`「まとめてインストール」)。

## 2. PWA(Service Worker・manifest)

- [ ] `public/manifest.webmanifest`、`public/apple-touch-icon.png`、`public/icons/`(`scripts/generate-icons.mjs` を既存アプリから複製)。
- [ ] `scripts/sw/apps.mjs` の `SW_APPS` に足し、`node scripts/sync-sw.mjs` で `public/sw.js` を生成して**一緒にコミット**する。`src/lib/swSync.test.ts` を置く(`docs/MONOREPO.md`「Service Worker」)。

## 3. CI

- [ ] `.github/workflows/ci-<name>.yml`(既存の `ci-yume.yml` などを複製)。共通ジョブ `_app-ci.yml` を `app: apps/<name>` で呼ぶ。`paths` に `apps/<name>/**`・`packages/core/**`・`scripts/**`・`package-lock.json` を含める。
      `e2e: true` で E2E も共通ジョブで走る。固有の `schema.sql` を持つなら `check-schema: true`。
- [ ] `.claude/verify.steps` に `<name>-lint` / `-typegen` / `-typecheck` / `-test` / `-build` を足す(CI と同じ順)。`check-schema: true` なら `<name>-schema`(`npm run check:schema`)も `-lint` の直後に足す(`newAppChecklist.test.ts` が見る。#493)。
- [ ] `docs/MONOREPO.md` の CI の表と、`CLAUDE.md` の `verify.steps` の対象、ルート `package.json` の `description`・`dev:*` / `build:*` を更新する(`docsConsistency.test.ts` が数を見る)。
- [ ] ブランチ保護(ruleset `protect-main`)の必須チェックは共通ジョブ名(`lint-build-test / lint-build-test`、`db-types-check / Supabase type drift check`)なので、新しいアプリでも足し直しは要らない。

## 4. DB(使うアプリだけ)

DB を使わないアプリ(端末の localStorage だけ)は、この節を飛ばす。

- [ ] **共通表**(`groups` / `group_members` / `group_invites` / `children` など)は、ルートの `supabase/schema.sql` が正。**アプリの `schema.sql` から共通表を変更しない**(安全検査が止める)。
- [ ] アプリ固有の表・関数は `<prefix>_*` で `apps/<name>/supabase/schema.sql` に置く。何度流しても同じ結果になる(冪等)ように書く。
- [ ] `scripts/db/check-schema-safety.mjs` の `APPS` に足す(接頭辞・Storage のバケット・共通表に置くトリガーがあれば名前と表)。関数も `<prefix>_` で始まる名前にする(始まらない関数は検査が止める。#494)。`schemaSafety.test.ts` が実際の `schema.sql` で確かめる。
- [ ] **DB の保護の標準**(#495・#496。古いアプリにも、この形でそろえてある):
      - 作成者・操作した人の列(`created_by`・`updated_by`・`done_by` など)は、利用者に任意の値を入れさせない(既定値 `auth.uid()` と RLS の `with check`、または before トリガーで `auth.uid()` に固定する)。更新できる列は、列の権限(`revoke update` → `grant update (列…)`)で絞る。
      - 子どもを指す列(`child_id`)は、見られる子どもだけにする(`children` の RLS を通す確認。例: あさノートの `records_check_child_access`)。
      - 枚数・件数の上限のトリガーは、親の行を `for no key update` でロックしてから数える(同時に足されても超えないように)。
      - `security definer` の関数は `set search_path = public` を付け、`revoke all on function … from public` と `… from anon` をする(Supabase は新しい関数に anon にも実行権を付ける)。トリガー専用なら `authenticated` からも外す(トリガーとしての実行には、呼んだ人の実行権は要らない)。`security invoker` の関数(トリガー関数を含む)にも `set search_path = public` を付ける。
      - 各アプリの `rls.test.sql` の冒頭で、「anon が実行できる security definer 関数が無い」「search_path を固定していない関数が無い」を確かめる(ほかのアプリの書き方をそのまま使う)。
- [ ] 権限のテスト: `supabase/tests/rls.test.sql` を書き、`scripts/test-db.sh`(`scripts/db/test-db.sh` を呼ぶだけ。共通表を使うなら `--common`)と `test:db` を置く。
      CI は `ci-<name>.yml` から `_db-rls-test.yml` を呼ぶ。ローカルは `DB_URL=... bash scripts/test-db.sh`(要 Postgres)。
- [ ] エラーの報告(`client_errors`): `packages/core/src/platform/clientErrorApps.ts` の `CLIENT_ERROR_APPS` とルートの `supabase/schema.sql` の `client_errors_app_check` に足し、`src/lib/appConfig.ts` に `export const CLIENT_ERROR_APP = clientErrorAppOf(APP_ID);` を置く。`layout.tsx` の `ClientErrorReporter`・`error.tsx` の `ErrorView`・`global-error.tsx` の `GlobalErrorView` には、`app` を手で書かずに `CLIENT_ERROR_APP` を渡す(#485。`newAppChecklist.test.ts` が見る)。
- [ ] 型: `npm run db:types`(`scripts/gen-db-types.sh`。Docker が要る)で `src/lib/db/database.types.ts` を作り、`ci-<name>.yml` から `_db-types-check.yml` を呼ぶ。共通表の変更時は全アプリの型を作り直す。
- [ ] **本番への適用**: 共有の本番DBへ流すアプリは、`.github/workflows/db-deploy-production.yml` の対象に足す(`scripts/db/deploy-plan.mjs` の `TARGETS`・`scripts/db/apply-schemas.sh` の `ORDER`・workflow の `paths`・手動実行の `options`。順序は共通表の正の後ろ。`dbDeploy.test.ts` が3か所の一致を見る)。**`main` へのマージで本番 DB に自動適用される**ので、
      最初は `<NAME>_DB_DEPLOY_ENABLED` のリポジトリ変数が `true` になるまで警告のみにし、適用前に `check-schema-safety` を通す。**自分自身のパスはトリガーに含めない**(ワークフローを足しただけで本番へ適用されないように)。
      同じ DB に流すものは1本のワークフローにまとめ、順序を保つ(#360)。
- [ ] **Storage のバケットを足したら、退会の削除にも足す**: `supabase/functions/_shared/deleteAccountHandler.ts`(消す順と、家族へ引き継ぐものの扱い)と `supabase/functions/delete-account/index.ts`(バケットの定数と、消すパスの読み出し)。家族へ引き継ぐ記録の写真は残し、退会で連鎖して消える行の写真だけを消す(ほかのアプリの手順と同じ考え方)。`deleteAccountBuckets.test.ts` が、schema の `insert into storage.buckets` と退会で消すバケットの一致を見る(#484)。Edge Function は手動デプロイ(`apps/asa/docs/push-notifications-setup.md` の「退会」)。
- [ ] **Storage のバケットを足したら、写真の実体の後片づけにも足す**(#492): 写真のパスを持つ表に、消す予定へ入れるトリガーを置く(`drop trigger if exists <表>_storage_cleanup on <表>;` → `create trigger <表>_storage_cleanup after update of <パスの列> or delete on <表> for each row execute function storage_cleanup_enqueue('<バケット>', '<パスの列>');`。関数と表は共通表の正)。あわせて `supabase/functions/_shared/storageCleanupHandler.ts` の `STORAGE_REFERENCES` に、そのバケットのパスを持つ表・列を足し、`rls.test.sql` に「行を消すと予定に入る」を足す。`storageCleanupTriggers.test.ts` が、バケット・トリガー・`STORAGE_REFERENCES` の一致を見る。Edge Function(`cleanup-storage`)は手動で再デプロイ(`docs/storage-cleanup.md`)。
- [ ] **一覧は全件読む関数を使う(#490)**。増え続ける表の一覧は、`select(...)` をそのまま待たずに `@note/core/platform/db/fetchAllRows` の `fetchAllRows` を通す。PostgREST は1回に返す行数に上限(Supabase の `max_rows`。既定 1000)があり、超えた分は**誤りにならずに黙って欠ける**。並び順は `order` で渡し、最後に一意な列(主キー。既定 `id`、複数の列の主キーは `unique` に全部)を `fetchAllRows` が足す(一意でないと、ページの境目で行が重なる・抜ける)。試験は `@note/core/platform/testing/fakeSupabase`(`maxRows`・`unstableTies`)で 1000 行を超えても全件返すことを確かめる。

## 5. Vercel・Supabase の設定(オーナーの手作業)

- [ ] Vercel のプロジェクトを作る: Root Directory を `apps/<name>`、「ルート外のファイルを含める」を有効、つなぐリポジトリは必ず `mmtigers/AsaNote`(`docs/MONOREPO.md`「Vercel の設定」)。
- [ ] `apps/<name>/vercel.json` に、関係のない変更でビルドを飛ばす `ignoreCommand`(`bash ../../scripts/vercel-ignore-build.sh apps/<name>`)を入れる(`docs/MONOREPO.md`「関係のない変更ではビルドを飛ばす」。`newAppChecklist.test.ts` が見る)。
- [ ] 同じ `vercel.json` に、デプロイを作るブランチを絞る `git.deploymentEnabled`(`main`・`<name>/**`・`preview-all/**` を `true`、`**` を `false`)を入れる(`docs/MONOREPO.md`「デプロイを作るブランチ」。`newAppChecklist.test.ts` が見る)。
- [ ] 環境変数(Production と Preview): `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`(DB を使うアプリ)。通知を使うなら `NEXT_PUBLIC_VAPID_PUBLIC_KEY`。
- [ ] Supabase(共有 DB を使う場合)の Authentication → URL Configuration → **Redirect URLs に新しいアプリの本番 URL(`https://<host>/**`)を登録**する。無いと、ログインのメールのリンクが Site URL(あさノート)へ飛ぶ。
- [ ] 本番 URL が決まったら `docs/MONOREPO.md` の Vercel の表に書く。**URL(ドメイン)を後から変えると、端末に入れた PWA は別のサイト扱いになる**(データ・ログイン・通知を引き継げない)ので、公開前に決める。
- [ ] 通知を使うなら `apps/asa/docs/push-notifications-setup.md`(Edge Function・cron は手動デプロイ)。

## 6. 最後に

- [ ] `bash ~/.claude/skills/verify-handoff/verify.sh --keep-going --only apps/<name>`(または `devx/skills/verify-handoff/verify.sh`)が通る。
- [ ] ルートで `cd apps/asa && npx vitest run src/lib/newAppChecklist.test.ts` が通る(全アプリ分の配線を見る)。
