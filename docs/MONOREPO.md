# モノレポ運用メモ

## 構成と方針

- npm workspaces(`apps/*`)。依存のロックはルートの `package-lock.json` 1つ。
- 共通コードは `packages/core`(`@note/core`)に置く。ビルド不要で、TS のソースをそのまま公開し、Next.js 側が取り込んで変換する
  (Next の Turbopack / webpack は、workspaces のパッケージを自動で変換するので `transpilePackages` は不要)。
  アプリからは `import { ... } from "@note/core/platform/date"` のように、`src/` 配下のパスで取り込む。
  `package.json` の `exports` で公開するのは、`.ts`(`./*`)、`auth.tsx`、UI 部品(`./components/*` は `.tsx`)。
  `.tsx` を足すときは、`exports` に対応するパターンを足すこと。
- `supabase/` は**あさノートのものをルート直下のまま**残している(共有DBの共通表の定義の正。
  `db-deploy-production.yml` が本番DBへ自動適用するため、パスを変えない)。
  よるノートの `schema.sql` などは `apps/yoru/supabase/`。統合は別フェーズで検討する。
- 端末内データ(localStorage / IndexedDB)のキー名は変えていない。

## CI / DB 反映

| ワークフロー | 対象 | 備考 |
|---|---|---|
| `ci.yml` | あさノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`)+ 共通表の正(ルートの `supabase/schema.sql`)の DB の権限(RLS)のテスト(`_db-rls-test.yml`。テストはルートの `supabase/tests/rls.test.sql`。#491)・型ずれの検査 |
| `ci-yoru.yml` | よるノート | 共通ジョブ(`_app-ci.yml`、`check-schema: true`)を呼ぶ(`e2e: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`。#491)・型ずれの検査 |
| `ci-oya.yml` | おやノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査 |
| `ci-sakuhin.yml` | かざるノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。型はルートの `supabase/schema.sql`(共通表の正)にも依存するので、ルートの `supabase/` の変更でも走る(ルートの schema.sql を変えたら `apps/sakuhin` でも `npm run db:types`) |
| `ci-yume.yml` | ゆめノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。型はルートの `supabase/schema.sql`(共通表の正)にも依存するので、ルートの `supabase/` の変更でも走る(ルートの schema.sql を変えたら `apps/yume` でも `npm run db:types`) |
| `ci-gohan.yml` | ごはんノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`・`check-schema: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。ゆめノートと同じ形(共有の本番DBに `gohan_*` 表を置く。`apps/gohan/docs/SPEC.md` §6) |
| `ci-kaden.yml` | かでんノート | 共通ジョブ(`_app-ci.yml`、`check-schema: true`・`e2e: true`)を呼ぶ + DB の権限(RLS)のテスト・型ずれの検査(`kaden_*` 表。`apps/kaden/docs/SPEC.md` §9.3) |
| `ci-ie.yml` | いえノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`・`check-schema: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。ごはんノートと同じ形(共有の本番DBに `ie_*` 表を置く。`apps/ie/docs/SPEC.md` §8) |
| `ci-osake.yml` | お酒ノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`・`check-schema: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。いえノートと同じ形(共有の本番DBに `osake_*` 表を置く。`apps/osake/docs/SPEC.md` §8・§9.2)。DB の権限のテスト本体は、そのアプリの `supabase/tests/rls.test.sql` |
| `ci-eiga.yml` | えいがノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`・`check-schema: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。お酒ノートと同じ形(共有の本番DBに `eiga_*` 表を置く。`apps/eiga/docs/SPEC.md` §8・§9.2)。DB の権限のテスト本体は、そのアプリの `supabase/tests/rls.test.sql` |
| `ci-tabi.yml` | たびノート | 共通ジョブ(`_app-ci.yml`)を呼ぶ(`e2e: true`・`check-schema: true`)+ DB の権限(RLS)のテスト(`_db-rls-test.yml`)・型ずれの検査。えいがノートと同じ形(共有の本番DBに `tabi_*` 表を置く。`apps/tabi/docs/SPEC.md` §8・§9.4) |
| `_app-ci.yml` | 共通(再利用ワークフロー) | 依存の検査・lint・型・単体テスト・ビルド、更新履歴の検査、E2E(`e2e: true` のとき。ビルドを1回にするため同じジョブで動かす。#364)。`app` で対象アプリを渡す。`working-directory` はアプリ、`npm ci` はルートで実行。**必須のステータスチェック(ruleset `protect-main`)は、このジョブの名前 `lint-build-test / lint-build-test` なので、E2E も必須になる**(以前は別ジョブで、必須ではなかった) |
| `_db-rls-test.yml` | 共通(再利用ワークフロー) | DB の権限(RLS・RPC)のテスト。`postgres:16` を立て、`app` のディレクトリの `scripts/test-db.sh` を実行する。asa(共通表の正。`scripts/db/test-db.sh --root`)・yoru・oya・sakuhin・yume・gohan・ie・kaden・osake・eiga・tabi が呼ぶ(#364・#491) |
| `ci-core.yml` | 共通コード | `packages/core` の lint・型検査・テスト + 共通表の型(`src/platform/db/shared.types.ts`)の型ずれの検査(`_db-types-check.yml`。ルートの `supabase/schema.sql` から生成。#363) |
| `ci-edge-functions.yml` | Edge Function(両アプリ) | `supabase/functions/*/index.ts`・`apps/yoru/supabase/functions/*/index.ts` の `deno check`(#301)。関数・その取り込み先の変更時だけ走る。ドラフトでは走らない。ローカルの `verify.steps` には含めない(Deno が要るため) |
| `_db-types-check.yml` | 共通(再利用ワークフロー) | 型ずれの検査(素の Postgres 16 へ `schema.sql` を2回適用し、生成した型とコミット済みの型を比べる)。`ci.yml`・`ci-yoru.yml` が、SQL・型定義のパスを入力として渡して呼ぶ。Supabase CLI の版はここの1か所だけ |
| `db-deploy-production.yml` | 共有の本番DB(おやノート以外の10アプリ) | 10個の schema(`supabase/schema.sql`・`apps/{yoru,sakuhin,yume,gohan,ie,kaden,osake,eiga,tabi}/supabase/schema.sql`)のうち、**前回うまく適用できた時点から変更があったものだけ**を、**正 → よるノート → さくひん → ゆめ → ごはん → いえ → かでん → お酒 → えいが → たび**の順に適用する。**適用の前に、environment `production-db` で所有者の承認が要る**(#710。設定は `apps/asa/docs/SPEC.md` の 8.2)(#360。旧 `db-deploy*.yml` 4本を1本にした)。手動実行は入力 `targets`(all / 1つ)。あさノート(共通表の正)とよるノート以外は、アプリごとのリポジトリ変数 `<アプリ名の大文字>_DB_DEPLOY_ENABLED` が `true` になるまで流さず、警告を出す。適用前に、アプリの schema が自分の表だけに触れることを全対象で検査(`scripts/db/check-schema-safety.mjs`)し、1つでも違反なら何も流さない。途中で失敗したら後続は流さない。**自分自身のパスはトリガーに含めない**(ワークフローを足しただけで本番へ適用されないように)。計画は `scripts/db/deploy-plan.mjs`、適用は `scripts/db/apply-schemas.sh`(テスト: `apps/asa/src/lib/dbDeploy.test.ts`) |
| `db-deploy-oya.yml` | おやノート → **おやノート専用の**本番DB | `apps/oya/supabase/schema.sql` の変更で、所有者の承認の後に適用(#710。`db-deploy-production.yml` と同じ environment)。Secret は `OYA_SUPABASE_DB_URL`(`SUPABASE_DB_URL` とは別)。リポジトリ変数 `OYA_DB_DEPLOY_ENABLED=true` まで未稼働(警告のみ)。接続先にあさノート・よるノートの表があれば中止する |

**CI の起動条件(#225。Actions の無料枠・月2,000分を守るため)**: `ci.yml`・`ci-yoru.yml`・`ci-oya.yml`・`ci-sakuhin.yml`・`ci-yume.yml`・`ci-gohan.yml`・`ci-ie.yml`・`ci-osake.yml`・`ci-eiga.yml`・`ci-tabi.yml`・`ci-kaden.yml`・`ci-core.yml` は、`main` への push では走らせず、`main` への PR だけで走る。さらに `paths` で、そのアプリ(core は `packages/core`)・共通コード・`supabase/`・`scripts/`・`docs/`・ルートの `*.md` と package・`.nvmrc`・`.github/`・`.claude/`(検証手順 `verify.steps`)に関わる変更だけが対象(他方のアプリだけの変更では走らない)。**ドラフトの PR では走らせない**(全ジョブに `if: !github.event.pull_request.draft`。ready にした時と、その後の push で走る)。マージ後の統合ミスは CI では検出しない。`db-deploy-production.yml` は本番DBへの反映なので、push のまま。Node の版は `.nvmrc`(ルート)の1か所で、全ワークフローの `setup-node` が読む。

`check-release-notes.mjs` はルートの `scripts/` に1つだけ置き、各アプリの CI が `working-directory` をアプリにして実行する(あさノート・よるノートで共通。テストは `apps/asa/src/lib/releaseNotesCheck.test.ts`)。アプリ単位で動く(変更ファイルはアプリ相対、lock の version はルートの
`package-lock.json` の `packages["apps/<app>"]` を見る)。
`packages/core/src/` の変更は、**そのアプリから届く core のモジュールのときだけ**、そのアプリの「ユーザー向けの変更」として扱う(#200、#359)。届くかどうかは、アプリのソース(テスト・e2e・docs を除く)が `@note/core/*` で import するモジュールと、そこから core の中の相対 import で辿れるモジュール(`coreModulesReachableFrom`)で決める。つまり core を変えたら、**そのモジュールを使うアプリだけ**で更新履歴と版上げが要る(あさノート・よるノートは core のほぼすべてに届く。かでんノートなどは一部だけ)。動的な `@note/core/${…}` の import や、解決できない import があって絞れないときは、安全側として core の変更をすべて対象にする。lint・型・単体テスト・ビルドは、引き続き全アプリで走る(絞るのは更新履歴の要求だけ)。載せない変更は `[skip release-note]` / `no-release-note` で除外する(例外指定は PR 全体に効く)。

## Vercel の設定(あさノート・本番切り替え時)

プロジェクトの Settings で:

1. **Root Directory** を `apps/asa` にする。
2. **Include source files outside of the Root Directory in the Build Step** を有効のままにする(既定は有効)。
   Phase 1 で `packages/core` を使う時に必須。
3. Install Command は既定(`npm install`。ルートの lock を使う)のままで良い。Build Command も既定。
4. 環境変数・ドメインは変更不要。

### よるノートの Vercel プロジェクト

別プロジェクトで、Root Directory を `apps/yoru` にしている(「ルート外のファイルを含める」も有効)。

| アプリ | Vercel のプロジェクト名 | 本番 URL | つなぐリポジトリ |
|---|---|---|---|
| あさノート | `asa-note` | `asa-note.vercel.app` | `mmtigers/AsaNote`(Root Directory `apps/asa`) |
| よるノート | `yoru-note` | `yorunote-mm.vercel.app` | `mmtigers/AsaNote`(Root Directory `apps/yoru`) |
| おやノート | `oya-note-mm` | `oya-note-mm.vercel.app`(2026-12-17 公開。Supabase は、おやノート専用のプロジェクト `Oya-note`) | `mmtigers/AsaNote`(Root Directory `apps/oya`) |
| かざるノート | `sakuhin-note` | `sakuhin-note.vercel.app` | `mmtigers/AsaNote`(Root Directory `apps/sakuhin`) |
| ゆめノート | `yume-note-mm` | `yume-note-mm.vercel.app`(2026-12-17 公開) | `mmtigers/AsaNote`(Root Directory `apps/yume`) |
| かでんノート | `kaden-note` | `kaden-note.vercel.app`(`apps/kaden/docs/SPEC.md` §11 K8) | `mmtigers/AsaNote`(Root Directory `apps/kaden`) |
| いえノート | `ie-note` | `ie-note.vercel.app`(`apps/ie/docs/SPEC.md` §12) | `mmtigers/AsaNote`(Root Directory `apps/ie`) |
| お酒ノート | `osake-note-mm` | `osake-note-mm.vercel.app`(2026-12-17 公開) | `mmtigers/AsaNote`(Root Directory `apps/osake`) |
| えいがノート | `eiga-note-mm` | `eiga-note-mm.vercel.app`(2026-12-17 公開) | `mmtigers/AsaNote`(Root Directory `apps/eiga`) |
| たびノート | `tabi-note` | `tabi-note-two.vercel.app`(`tabi-note.vercel.app` は使えず、Vercel が `-two` を付けた。`apps/tabi/docs/SPEC.md` §12) | `mmtigers/AsaNote`(Root Directory `apps/tabi`) |
| ごはんノート | `gohan-note` | `gohan-note-seven.vercel.app`(`gohan-note.vercel.app` は別の人が使用中のため、Vercel が `-seven` を付けた。`apps/gohan/docs/SPEC.md` G18) | `mmtigers/AsaNote`(Root Directory `apps/gohan`) |

- 本番 URL は、オーナーが共有した URL で確認した(2026-10-13。かざるノートは公開した 2026-11-30)。**よるノートの URL(`yorunote-mm`)は、プロジェクト名(`yoru-note`)と一致しない**ので、プロジェクト名から推測しないこと(以前は表が取り違えていた。#228)。

- **つなぐリポジトリは、必ず `mmtigers/AsaNote`**(このリポジトリ)にする。2026-10-07 に、アーカイブした旧 `mmtigers/YoruNote` につないだプロジェクトで公開してしまい、#171 以降の版が届かず、`v0.2.0` のまま止まった(実機の更新履歴で発覚)。作ったら、Settings → Git で、つなぎ先のリポジトリを確かめること。
- 環境変数は `NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_ANON_KEY`・`NEXT_PUBLIC_VAPID_PUBLIC_KEY`(Production と Preview)。かざるノートは通知を使わないので、最初の2つだけ。
  あさノートの `NEXT_PUBLIC_SUPABASE_ANON_KEY` は Sensitive で、Vercel の画面から値を読めない。新しいプロジェクトに入れるときは、Supabase の Project Settings → API Keys(Legacy)の `anon` `public` を使う(`service_role` は使わない)。
- ログインのメールのリンク用に、Supabase の Authentication → URL Configuration で、**Site URL をあさノートの本番 URL(`https://asa-note.vercel.app`)にし、Redirect URLs によるノートの本番 URL(`https://yorunote-mm.vercel.app/**`)を登録する**(あさノートとよるノートは同じ Supabase プロジェクトで、ログインのメールのリンクの戻り先は、Redirect URLs に無いと Site URL=あさノートへ飛ぶ)。
- かざるノートも同じ Supabase プロジェクトでログインする。Redirect URLs にかざるノートの本番 URL(`https://sakuhin-note.vercel.app/**`)も登録する(`apps/sakuhin/README.md`)。
- ごはんノートも同じ Supabase プロジェクトでログインする。Redirect URLs にごはんノートの本番 URL(`https://gohan-note-seven.vercel.app/**`)も登録済み(`apps/gohan/README.md`)。
- ゆめノートも同じ Supabase プロジェクトでログインする。Redirect URLs にゆめノートの本番 URL(`https://yume-note-mm.vercel.app/**`)も登録済み(`apps/yume/docs/launch.md`)。`-mm` の付かない `yume-note.vercel.app` は別の人のサイトなので、登録しない。
- いえノートも同じ Supabase プロジェクトでログインする。Redirect URLs にいえノートの本番 URL(`https://ie-note.vercel.app/**`)も登録済み(`apps/ie/README.md`)。
- お酒ノートも同じ Supabase プロジェクトでログインする。Redirect URLs にお酒ノートの本番 URL(`https://osake-note-mm.vercel.app/**`)も登録済み(`apps/osake/README.md`)。`-mm` の付かない `osake-note.vercel.app` は別の人のサイトなので、登録しない。
- えいがノートも同じ Supabase プロジェクトでログインする。Redirect URLs にえいがノートの本番 URL(`https://eiga-note-mm.vercel.app/**`)も登録済み(`apps/eiga/README.md`)。`-mm` の付かない `eiga-note.vercel.app` は別の人のサイトなので、登録しない。
- **本番 URL(ドメイン)を変えると、端末に入れた PWA は別のサイト扱いになる**(端末内のデータ・ログイン・通知の登録を引き継げない)。プロジェクト名の変更でドメインが変わりうるので、公開後は変えないこと。

### 関係のない変更ではビルドを飛ばす(Ignored Build Step)

1回の push で、アプリごとの Vercel プロジェクトがそれぞれデプロイを始める。無料枠は1日100デプロイなので、各アプリの `vercel.json` の `ignoreCommand` で、`scripts/vercel-ignore-build.sh` を呼び、そのアプリに関係のない変更ではビルドを飛ばす(2026-12-05。この日は上限に達し、プレビューが止まった)。

- 前回ビルドに成功したコミット(`VERCEL_GIT_PREVIOUS_SHA`)と今のコミットを比べ、`apps/<app>`・`packages`・`scripts`・ルートの `package.json` / `package-lock.json`・`.nvmrc` に変更が無ければ飛ばす。1回の push に複数コミットがあっても、間の変更を取りこぼさない。
- 前回のコミットが無い・取得できないとき(ブランチの最初のデプロイなど)は、必ずビルドする。迷ったらビルドする。
- 「ルート外のファイルを含める」が有効であることが前提(スクリプトを `../../scripts/` で読む)。新しいアプリを足したら、その `apps/<app>/vercel.json` も同じ形で足す。
- Vercel の画面の Settings → Git → Ignored Build Step に別のコマンドが入っていると、画面の値が `vercel.json` より優先されることがある。効かないときは画面の値を空にする。

### デプロイを作るブランチ(git.deploymentEnabled)

ビルドを飛ばしても(上の Ignored Build Step や、Vercel の「Skip unaffected projects」)、デプロイの記録は `CANCELED` として作られ、1日100件の上限に数えられる(2026-12-12。直近24時間で記録 162 件・実ビルド 78 件の時点で上限に達し、朝のプレビューが止まった)。そこで、各アプリの `vercel.json` の `git.deploymentEnabled` で、記録そのものを作るブランチを絞る。

```json
"git": {
  "deploymentEnabled": {
    "main": true,
    "<app>/**": true,
    "preview-all/**": true,
    "**": false
  }
}
```

| ブランチ | デプロイが作られるプロジェクト |
| --- | --- |
| `main`(マージ) | 全アプリ(ビルドするのは変更のあったアプリだけ。ほかは `CANCELED`) |
| `<app>/…`(例: `ie/fix-login`) | そのアプリだけ(1件)。プレビューを見たいときはこの名前にする |
| `preview-all/…` | 全アプリ。`packages/core`・ルートの `package-lock.json` など共通の変更をプレビューで確かめたいとき |
| それ以外(`feat/…`・`fix/…`・`dependabot/…`・`ccr-…` など) | 作らない(0件)。CI(GitHub Actions)は Vercel のプレビューを使わないので影響はない |

- 複数の規則に当たるときは、`true` が1つでもあればデプロイする(`main` は `**` にも当たるが作られる)。パターンは minimatch。`*` は `/` をまたがないので、`**` を使う。
- 効くのはそのコミットの `vercel.json`。既存のブランチは、`main` を取り込むまで前の動き(全アプリ分の記録)のまま。
- 公開するアプリが増えると、`main` へのマージ1回の記録も増える(10アプリで10件)。上限は 86400 秒あたり 100 件なので、そのときはマージを1日10回ほどまでにする。
- 新しいアプリを足したら、その `apps/<app>/vercel.json` にも同じ形で入れる(`newAppChecklist.test.ts` が見る)。

### 切り替えの順序

1. PR のプレビュー(Vercel の Preview)が、Root Directory 変更前は**失敗する**のは想定どおり。
2. 立ち会える時間に、Vercel の Root Directory を `apps/asa` に変更する。
3. **直後に** PR を `main` へマージする(変更〜マージの間に `main` のビルドが走ると、旧構成の `main` が失敗する)。
4. 本番デプロイの成功と、画面・同期の動作を確認する。

ビルドが失敗しても、公開中の本番(直前の成功デプロイ)は置き換わらない(Vercel の通常の挙動)。

### 切り戻し

1. GitHub で、この変更のマージコミットを revert する PR を `main` へ入れる(旧構成に戻る)。
2. Vercel の Root Directory を空(リポジトリのルート)に戻す。
3. 急ぐ場合は、Vercel の Deployments から直前の成功デプロイを **Promote to Production**(即時に戻せる)。

新しいアプリを足すときのチェックリストは `docs/NEW_APP.md`(#366)。

## 共通の設定(tsconfig・ESLint)

- `tsconfig.base.json`(ルート): `apps/*`(asa・yoru・oya・sakuhin・yume・kaden・gohan・ie・osake・eiga・tabi)と `packages/core` の計12か所の `tsconfig.json` が `extends` する、型検査の共通の土台。アプリごとに違うもの(`allowJs`・`incremental`・Next のプラグイン・`@/*` のパス・`include`)だけ、各 `tsconfig.json` に残す。
- `eslint.base.mjs`(ルート): `apps/*` と `packages/core` の計12か所の `eslint.config.mjs` が取り込む、`eslint-config-next` の共通の土台。`ignore` など固有の設定は各 `eslint.config.mjs` に残す。`eslint.config.*` という名前にしないのは、ルートで eslint を動かしたときに自動で拾われないようにするため。
- Vercel のあさノートのプロジェクトは「ルート外のファイルを含める」設定(上記)が有効なので、ルートの `tsconfig.base.json` を `extends` できる。この設定を切ると、ビルドが通らなくなる。
- **devDependencies はルートへ寄せない(#367)**。eslint・typescript・vitest・@playwright/test・tailwindcss・@testing-library/* など約15個を、7か所の `package.json` が同じ版で宣言している。寄せる案と比べて、次の理由で現状を維持する: ①版のずれは 0、lock の入れ子の重複も 0 で健全(`apps/asa/src/lib/workspaceDeps.test.ts` が「ずれ 0」を保つ)。②Vercel は Root Directory がアプリ・Install はルートの lock なので、寄せても動くはずだが、本番のビルド設定への影響を実機で確かめられない。③dependabot は minor/patch を1本にまとめるため、触る `package.json` が多いことは、レビューの負担にしかならない。`packages/core` の `peerDependencies`(react・next)は、devDependencies にも固定の版で持つ(ホイストに頼らない)。
- `vitest.config` / `playwright.config` は、アプリごとに中身が実質違う(対象ファイル・並列数・ポート・ブラウザの扱い)ため、共通化していない。

## 日付と「今日」の基準(#369)

「今日」をどのタイムゾーンで決めるかは、アプリごとに**意味が違う**ので、統合していない。新しく日付を扱うときは、下の表のどれに当たるかを先に決める。

| 対象 | 「今日」の基準 | 日付の持ち方 | 実装 |
| --- | --- | --- | --- |
| あさノート・よるノート・さくひん・ゆめ・ごはん | **端末のローカル時刻**(日本の端末なら JST) | 文字列 `"YYYY-MM-DD"` | `@note/core/platform/date`(`toDateInputValue`・`addDays` など) |
| おやノート | **JST に固定**(端末の設定に依存しない。SPEC §4。DB も同じ基準で未来日を拒否する) | 文字列 `"YYYY-MM-DD"` | `apps/oya/src/lib/jst.ts`(`todayJst`・`isFutureJst`)。日数の加減は core の `addDays` をそのまま使う(暦の計算でタイムゾーンに依らない) |
| かでんノート | 端末のローカル時刻 | `Date`(正午に寄せて時差のずれを避ける) と文字列 | `apps/kaden/src/lib/dates.ts`(`ds`・`addDays`・`daysBetween`)。core の文字列版とは型が違うので共通化していない |
| Edge Function(リマインド・通知) | **JST に固定**(サーバーは UTC で動くため) | 文字列 | `supabase/functions/_shared/pushCommon.ts`(`Asia/Tokyo`) |

- **海外の端末**: ローカル基準のアプリは、端末のタイムゾーンで日付が決まる(例: 米国西海岸で朝に記録すると、その地の日付)。一方リマインドは JST 基準なので、海外では「今日の記録がまだ」の判定と端末の日付が数時間〜半日ずれることがある。家族の生活圏は日本を前提にしており、海外対応は現時点では範囲外(一般公開で海外の利用を想定する段階で見直す。#291)。
- **おやノートだけ JST 固定**なのは、親が複数の端末・場所から同じ「その日の記録」を見るため。ローカル基準に寄せない。
- **開いたままの画面の「今日」**: 画面やレイアウトで「今日」を持つときは、`useState` で一度だけ求めず、`@note/core/platform/useToday` の `useToday()` を使う(次のローカルの 0 時と、アプリに戻ったとき(`visibilitychange`・`focus`)に更新される。#488)。PWA は開いたまま日をまたぐため、一度だけ求めると、今日を未来日として拒否したり、前日・去年に記録したりする。
- **静的な HTML に「今日」を描かない**: 画面はビルド時に HTML になるので、`useToday()` などの値を最初から描くと、ビルドした日の日付が HTML に残る。別の日に開くと端末の描画と食い違い、React のエラー(#418)になる。日付を最初から出す画面は、`@note/core/platform/components/ClientOnly` で包む(あさノートのホームと、あさ・よるの「データ」)。読み込みが終わるまで日付を出さない画面(よるノートのホームなど)は、包まなくてよい。各アプリの E2E(`e2e/hydration.spec.ts`)が検査する。
- **`toISOString().slice(0, 10)` は使わない**: UTC の日付なので、日本時間の 0〜9 時は前日になる。今日は `toDateInputValue(new Date())`、タイムスタンプの日付は `toDateInputValue(new Date(ts))`。`apps/asa/src/lib/localDates.test.ts` が全アプリと core を検査する(おやノートと、日本時間に固定した計算は除外)。
- `new Date("YYYY-MM-DD")` は UTC の 0 時として解釈され、JST では前日になる。日付文字列のパースは必ず上の関数を経由する(core の `parseDateInputValue` の冒頭コメント)。

## 複数行の保存(#487)

1回の「保存」で、複数の表(または複数の行)を別々のリクエストで順に書くときは、途中で通信が切れても、重複や孤立した行を残さず、やり直せるようにする。

- **id は端末で決める**。入力の画面を開いたときに `crypto.randomUUID()` で決め(`useState(() => crypto.randomUUID())`)、やり直しでも同じ id を使う。リクエストのたびに作らない(DB の既定値に任せない)。
- **やり直しは冪等にする**。同じ id の行がすでにある(`23505`)なら、前の試行の行とみなし、いまの入力に直して続ける(ゆめノートの `createDream`)。子の行は、まだ自分しか知らない新しい行の下にあるので、消して入れ直してよい。
- **途中で失敗したら、作った親の行を消して戻す**(補償。子の行は外部キーの連鎖で消える)。戻すのにも失敗したら、報告(`reportHandledError`)だけして元の誤りを出す(やり直しで同じ id を使うので、重複はしない)。書けたのに応答だけ失われた行を消さないよう、ほかの行が指している親は外部キーが消させない形にする(ごはんノートの版と記録)。
- 家族が同時に書いた行との重なり(ごはんノートの版の番号)は、自分の前の試行(作った人と中身が同じ)と区別して知らせる。
- 1つの表への複数行の `insert` は、1回のリクエストなら全部入るか何も入らない(分けない)。
- 1つの DB の関数(RPC)にまとめると、途中の状態そのものが無くなる(たびノートの `tabi_mark_visited`)。表や権限の変更が要るので、上の形で足りないときに使う。
- 例: ごはん `saveRecord`、たび `recordVisit`、いえ `addItem`、えいが `createMovie`。試験は `@note/core/platform/testing/fakeSupabase`(メモリの中の表。`failNext` で、書く前の失敗・書いたあとの応答の喪失を起こせる)。

## 注意

- `next dev` はアプリのディレクトリに `AGENTS.md` / `CLAUDE.md` を自動生成する(内容はルートと同じ)。
  生成物なのでコミットして差し支えない。
- コード中の `#62` などの Issue 番号は、取り込み前のリポジトリでは別々の番号体系だった。
  よるノート側(`apps/yoru`)の番号は、アーカイブした旧 `yorunote` リポジトリの Issue を指す。

## Edge Function の共通ロジック(`pushCommon.ts`。生成コピー)

あさノート(ルートの `supabase/functions/`)とよるノート(`apps/yoru/supabase/functions/`)の Edge Function は、別々の場所から
デプロイする。そのため、`packages/core` のような共有や、ディレクトリをまたぐ import は使えない(プロジェクトの外のファイルを
デプロイで取り込めるかは、実際にデプロイしないと分からず、失敗するとリマインドが止まる。#202)。

- 認証(`isAuthorizedSecret`)・購読への送信(`sendToSubscriptions`)・日時・リマインド対象の選択など、**コードが同一のもの**は
  `supabase/functions/_shared/pushCommon.ts` に置く。**正はあさノート側**。
- よるノート側(`apps/yoru/supabase/functions/_shared/pushCommon.ts`)は、`node scripts/sync-push-common.mjs` が作る
  **バイト単位で同一のコピー**。**直接編集しない**。正を直したら、スクリプトを実行してコピーを作り直し、一緒にコミットする。
- ずれたら CI が失敗する(`pushCommonSync.test.ts`。あさノート側・よるノート側の両方にある。片方のアプリだけを直しても、
  どちらかの CI が気づく)。
- アプリごとに違うもの(通知の文言 `reminderPayload` / `partnerRecordPayload`、あさノートだけが使う追いつき窓・印の解除)は、
  各アプリの `pushLogic.ts` に残す。`pushLogic.ts` は共通部分を再 export するので、呼び出し側の import は変わらない。

## Service Worker(`public/sw.js`。生成ファイル)

`apps/*/public/sw.js` は、雛形から**生成した**ファイル。直接編集しない(#358。以前は6アプリに手でコピーしていて、あさノートだけ修正が入らないまま古い形で残った)。

- 雛形は `scripts/sw/sw.template.js`(キャッシュ・取得の方針)と `scripts/sw/push.template.js`(Push 通知。あさノート・よるノートだけが入れる)。
- アプリごとの違い(キャッシュ名・先頭のコメント・Push の有無と既定の文言)は `scripts/sw/apps.mjs`。
- 直したら `node scripts/sync-sw.mjs` で全アプリの `sw.js` を作り直し、**生成した `sw.js` も一緒にコミットする**。`--check` でずれの確認だけできる。
- ずれたら CI が失敗する(各アプリの `src/lib/swSync.test.ts`)。あさノートの `swBehavior.test.ts` は、取得の方針(`/_next/static/` だけキャッシュ優先、それ以外はネットワーク優先)を確かめる。
- 方針を変えたら、端末に残った旧キャッシュを一掃するため、そのアプリの `cacheName` の版を上げる(`apps.mjs`)。生成結果が同じアプリは上げない。
- Service Worker の不具合は端末に残る。方針を変えたら、実機で(オフライン起動・Push 通知)確認する。
- 通信できないときの画面は、開いたことのある画面 → 同じパスで開いたことのある画面(クエリだけ違うもの。`/item?id=…` など)→「/」の順で返す(#425)。クエリで中身を変える画面を、一度も開いたことがなくても圏外で開けるようにしたいアプリは、`ServiceWorkerRegister` に `precachePages={["/item"]}` のように渡す(Service Worker に画面の殻をキャッシュさせるメッセージ `CACHE_PAGE_URLS`。ゆめノートが使っている)。
- 新しいアプリを足すときは、`apps.mjs` に足して `node scripts/sync-sw.mjs` を実行し、そのアプリに `swSync.test.ts` を置く。

## まとめてインストール(`installFlow.ts` / `InstallBridge`)

設定の「ほかのノート」(`OtherNotes`)で、選んだノートを順番にホーム画面へ入れる(Android の Chrome 向け)。

- ブラウザは、別オリジンのアプリを自動では入れられない(インストールのダイアログは、そのオリジンのページが、ユーザーの操作で出す)。そこで、選んだノートを**1つずつ開き**、開いた先で「ホーム画面に入れる」を1回押してもらい、押したら次のノートへ進む。最後は始めたノートの設定へ戻り、結果を出す。
- 開かれたノートは URL に `?install=1&back=<始めたノート>&queue=<残り>&done=<入れた>&skip=<飛ばした>` を持つ。各アプリの `layout.tsx` に置いた `<InstallBridge appId="…" />`(`@note/core/platform/components/InstallBridge`)が、この query があるときだけ全画面の案内を出す。途中の状態は URL にだけ持つ(別オリジンは端末内のデータを共有できないため)。
- **行き先の URL は、必ず `noteApps`(本番 URL の一覧)から組み立てる。** query は ID としてだけ読み、一覧にない値は捨てる(任意の URL へ飛ばされない。`installFlow.test.ts`)。
- ノート間のログインは、1回だけ使える引き継ぎのコード(URL の `#handoff-code=`。期限2分)で引き継ぐ。次のノートへ進むときも同じ(`handoffLink.ts`)。
  開く側が Edge Function `session-handoff` にコードを作ってもらい、開いた先がそれを交換して自分の新しいセッションを作る(`handoffExchange.ts`・`auth.tsx`)。
  ノートごとに別のセッションになるので、片方の更新・ログアウトがもう片方を巻き込まない(#489)。前提は、表 `session_handoff_codes`(ルートの schema.sql)と
  関数のデプロイ(`apps/asa/docs/push-notifications-setup.md`)。古い形(`#handoff=` に token そのもの)は受け取らない(#694。古いリンクで開かれても、URL の `#` は消す)。
  設計は `docs/session-handoff-design.md`。
- **入口のページ(未ログインでも開ける)**: あさノートの `/install`(`InstallEntry`)。ログインなしで、ノートを選んで入れられる。ここから始めたときは `entry=1` が途中のノートに引き継がれ、終わったら `/install`(`INSTALL_ENTRY_PATH`)へ戻る。人にノートを知らせるときは、このページの URL を渡す。独自ドメインにしたあと、ルートのドメインへ移す想定(そのときは、このページを置くノートと `INSTALL_ENTRY_PATH` を見直す)。
- おやノートは対象外(`INSTALL_EXCLUDED`・`HANDOFF_EXCLUDED`。別 DB・別アカウント)。iPhone・iPad は、インストールのダイアログを出せないので、まとめては入れられない(手順だけ案内する)。
- **新しいアプリを足したら**: `noteApps.ts` に足し、その `layout.tsx` に `InstallBridge` を置く。本番 URL を変えると、入れた PWA は別のサイト扱いになる(上の「Vercel の設定」)。

## 共通コード(`packages/core`)の方針

- **core は 3 つの層に分け、依存は `childRecord` → `family` → `platform` の一方向だけ**(#365)。このほかに、データと計算だけで、ほかの層に依存しない `map`(日本地図)がある。`platform`: 認証・日付・エラー報告・共通 UI など、どのアプリでも使うもの。`family`: 子ども・グループ(家族)。`childRecord`: 子どもの記録(同期・連絡メモなど。あさノート・よるノートだけが使う)。さらに `family/db`・`family/group` は `components`(UI)に依存しない。取り込みは `@note/core/<層>/...`。
  この向きは `eslint.base.mjs` の `appBoundaries`・`coreBoundaries`(`no-restricted-imports`)が強制し、`apps/asa/src/lib/eslintBoundaries.test.ts` が検出できることを保証する。アプリが他のアプリや core の内部パスに触れること、core が `@/`・`apps/` に依存することも同じ lint で禁止。

- **2つのアプリで同一にしたいものだけ**を移す。先回りの抽象化はしない。アプリ固有のもの(記録フロー・同期・選択肢など)は各アプリに残す。
- アプリ名・文言・localStorage のキー接頭辞などの違いは、引数や設定で渡して吸収する(共通コードの中でアプリを判別しない)。
  - 例: `@note/core/family/selectedChild` などは `createXxx(appId)` のファクトリで、各アプリの `src/lib/appConfig.ts`(`APP_ID`)を渡して
    アプリ用のインスタンスを作る。アプリ側には薄いラッパー(`src/lib/db/selectedChild.ts` など)を残し、import 元は変えない。
  - キー・イベント名は `${APP_ID}:...` で組み立てる。値は既存と同じ(`asa-note:` / `yoru-note:`)。
  - 例: 認証(`@note/core/platform/auth`)は、クラウド同期の呼び出し(`pullFromCloud` など)をコールバックで受け取る。
    アプリ側の `src/lib/auth/AuthProvider.tsx` が、自分の `sync.ts` の関数(モジュールレベルの安定した関数)を渡す。
  - 例: グループ管理(`@note/core/family/group/useGroupAdmin`)は、招待の文面に入るアプリ名(`APP_NAME`。`src/lib/appConfig.ts`)と、
    同期の関数(`pullFromCloud`)を引数で受け取る。画面(`app/group/page.tsx`)はアプリに残し、部品とフックは core から使う。
  - アプリごとの値に依存する部分(例: `useEffectiveChildId` は選択中の子ども)は、アプリ側のラッパー(`src/lib/db/children.ts`)に残す。
    各アプリの `src/lib/appStorageKeys.test.ts` が、キー名とイベント名が変わっていないことを固定している(変えると端末の保存済みの値が消える)。
  - 例: ログイン画面(`LoginView`)と更新履歴の画面(`UpdatesView`)は core にあり、各アプリの `app/login/page.tsx`・`app/updates/page.tsx` は、アプリの値(`createOtpCooldown(APP_ID)` のインスタンス、`releases`、`markVersionSeen`)を渡すだけの薄いラッパー。
  - 例: 同期(`sync.ts`)のうち、両アプリで同一の部分(ページ送りの取得 `fetchAllPages`、前面に戻ったときの取り込みの組み立て、同期の起動の購読、失敗の報告)は `@note/core/childRecord/cloudSync`。
    **push・pull の本体(どのテーブルを、どう変換して送る・取り込むか。よるノートは写真もある)は、アプリごとに違うので各アプリの `sync.ts` に残す**(#202 で、同期の流れ全体を core に置く案は、読みにくさと事故のリスクが重複の解消を上回るとして見送った)。
- 端末内データのキー名は変えない(変えるとユーザーの保存済みの状態が消える)。
- **UI 部品は「表示は core、値はアプリ」に分ける**(例: `SyncFailureNotice` は `failing` と `onDismiss` を props で受け取り、
  アプリ側のラッパーが自分の `syncStatus` を渡す)。リリース一覧や同期のように、アプリの値・関数に依存するものは core に直接 import しない。
- **Tailwind のクラスは、core の部品でも CSS に入れる必要がある。** Tailwind はアプリのディレクトリの外(`packages/core`)を自動では走査しないため、
  各アプリの `src/app/globals.css` に `@source "../../../../packages/core/src";` を置いてある(無いと、core へ移した部品のスタイルが本番だけ静かに欠ける。
  ビルドも型検査も通ってしまう)。各アプリの `src/app/globalsCss.test.ts` が、この指定が外れていないことを固定している。
  あわせて `@source not` で core のテストファイルは走査から外している(テスト内の文字、例えば `container.firstChild` が、クラス名と誤解されて余計なスタイルが作られるため)。
  core へ部品を移したら、ビルドした CSS(`.next/static/chunks/*.css`)のルールが移す前と変わらないことを確かめること。
- テストは共通コードの隣に置く(`packages/core/src/**/*.test.ts`)。移したファイルのテストをアプリ側に残さない。

## 同型コードの横展開(あさノート・よるノートに同じ欠陥がないか)

あさノート(`apps/asa`)とよるノート(`apps/yoru`)は、`queries.ts`・`records.ts`・`children.ts` など、同じ形のコードをアプリごとに持っている(core へ寄せていない部分)。
**片方のアプリで不具合を直すときは、もう片方に同じ欠陥がないかを、同じ PR の中で必ず確かめる。**

- 発端(#280・#282): よるノートで「子どもを複数にすると、以前の記録がカレンダーに出ない」不具合を直したとき、調べる範囲を `apps/yoru` に限り、同じ形のコードがあるあさノートを確かめなかった。
  あさノートは子どもが1人のあいだは症状が出ず、2人目を追加した時点で同じ不具合が起きる状態だった(ユーザーに指摘されて気づいた)。
- 手順: 直す箇所の**キーになる式**(例: `(r.childId ?? null) ===`、関数名、定数)を、`apps/` と `packages/core` の全体で検索する(`apps/<app>` だけに絞らない)。
  ```bash
  grep -rn "<キーになる式>" apps packages --include=*.ts --include=*.tsx | grep -v "\.test\."
  ```
  見つかったら、同じ PR で直すか、直さない理由(そのアプリでは発生しない根拠)を PR の本文に書く。
- 「症状が出ていない」は、欠陥がない根拠にならない(条件が揃うまで出ないだけのことがある)。
- 共有のテーブル(`children` など)や、共有の DB の更新は、**どのアプリのテーブルか**(`records` はあさノート、`evening_records` はよるノート)を、`schema.sql` で確かめてから SQL を書く。
- 同じ判定を2つ以上のアプリで使う(コピーを持つ)ことになったら、`packages/core` へ寄せることを検討する。
