# よるノート

帰宅から就寝までの夜のようすを、子どもが寝た後にサッと記録する家族向けメモアプリ。
[あさノート](../asa/README.md) の姉妹アプリです(同じリポジトリの `apps/asa`)。仕様は [docs/SPEC.md](./docs/SPEC.md) を参照。

## 技術スタック

- Next.js (App Router, TypeScript, Tailwind CSS)
- Supabase (Postgres / Auth) — 初期はあさノートと同じプロジェクトを共有(SPEC §7)
- Dexie.js (IndexedDB) — オフライン優先のローカルキャッシュ
- 手書きService Worker (`public/sw.js`) — PWAオフラインシェル・Push通知の受信
- Vitest / Testing Library(単体テスト)、Playwright(画面テスト)

## セットアップ

```bash
npm ci                             # リポジトリのルートで(全ワークスペースの依存を入れる)
cd apps/yoru
cp .env.local.example .env.local   # Supabaseの URL / anon key を設定
npm run dev
```

## Supabase(共有モード)

共通表(`groups` / `group_members` / `group_invites` / `children` と、`create_group` / `redeem_group_invite` / `get_group_members`)は
**あさノート側の `supabase/schema.sql` が正**です。同じプロジェクトを使う限り、よるノート側での作成は不要です。
認証は[メールのマジックリンク](../asa/README.md#認証メールのマジックリンク)で、Site URL / Redirect URLs に
よるノートのURLも追加してください。よるノート固有の表(`evening_*`)は、`apps/yoru/supabase/schema.sql`(このディレクトリの `supabase/schema.sql`)で作ります(SPEC §7)。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | 型チェック(事前に `npx next typegen`) |
| `npm run check:schema` | `supabase/schema.sql` が `evening_*` 以外(あさノートと共有する表)に触れていないかを検査 |
| `npm run db:types` | `schema.sql` から `src/lib/db/database.types.ts` を再生成(要 Docker) |
| `npm test` | 単体テスト |
| `npm run test:e2e` | ブラウザでの画面テスト(Playwright。先に `npm run build` が必要。初回は `npx playwright install chromium`) |
| `npm run build` | 本番ビルド |

## CI

`main` への PR ごとに GitHub Actions で次が走ります(`.github/workflows/ci-yoru.yml`。`main` への push・ドラフトの PR では走らず(ready にすると走ります)、あさノートだけの変更でも走りません。対象のパスを絞っています、#225)。

- `lint-build-test`: 更新履歴の検査(下の「Release notes check」。先頭の step)、依存の脆弱性検査(本番依存のみ)、lint、`check:schema`、型検査、単体テスト(カバレッジ)、ビルド
- `Supabase type drift check`(あさノートと共用の再利用ワークフロー `_db-types-check.yml`): 素のPostgresへ `schema.sql` を2回適用(べき等の確認)し、生成した型が `src/lib/db/database.types.ts` と一致するか確認
- 「Release notes check」(`lint-build-test` の先頭の step。以前は別ジョブ): ユーザーに見える変更があるのに `src/data/releases.ts` が更新されていない、またはversionが `releases.ts` / `package.json` / `package-lock.json` でずれていると失敗(例外は PR ラベル `no-release-note` か `[skip release-note]`)
- E2E(Playwright。`lint-build-test` の最後の step。以前は別ジョブ): ビルドしたアプリをスマホ幅のブラウザで操作(ログイン無し・端末内のデータだけ)。実DB・同期は対象外

## 現在の状況

段階0〜2(MVPと第2段階)が実装済みです(SPEC §9)。

- ログイン、グループ(作成/招待/参加/脱退)、子ども管理
- 記録フォーム(様子、節目の時刻、夕食、自由時間・友達、荒れ、からだ、メモ+写真、日記文プレビュー)
- 月カレンダー、下書き自動保存、前日の引き継ぎ、これまでの記録(一覧・編集・削除)
- オフラインでも保存でき、通信が回復すると自動で同期(写真は縮小して Storage へ)
- 傾向(様子の内訳・カレンダー・宿題開始・消灯の時間帯と様子/友達との約束・きっかけ・効いた対応)
- エクスポート(期間・子ども指定の印刷/PDF、CSV。写真は印刷/PDFに任意で含める)
- 夜のリマインドPush(「共有」タブで時刻を設定)と、パートナーが記録したときのPush(任意)。20時以降の未記録はアプリ内でもお知らせ。デプロイ手順は [docs/push-notifications-setup.md](./docs/push-notifications-setup.md)
- パートナーが今夜の記録を済ませているかをホームに表示
- 傾向の各項目をタップして、期間別の推移と該当する記録を見る
- 更新履歴(`/updates`。ホームに最新版のお知らせ)
- 試したこと・検討事項ボード(`/rules`。ルールの前後14日の荒れ率・消灯の時間帯を比較)
- あさノート連携の傾向(消灯の時間帯・夜の様子と翌朝。共有モードで翌朝の記録が読めるときだけ傾向タブに出る)
- ログイン無しでも、この端末だけで記録できる

まだこれからのもの: 第3段階(専門家向けレポートの整形など。必要になったら)。

### 運用で手作業が要るもの

- **`supabase/schema.sql` の変更**は、main へのマージ時に `Deploy DB schema (yorunote)`(`.github/workflows/db-deploy-production.yml`。共通表の正・さくひん・ゆめと1本にまとめ、正 → よるノートの順に流す)が本番へ自動適用します。リポジトリのシークレット `SUPABASE_DB_URL`(Session pooler の接続文字列)の登録が要ります。未登録の間は失敗するので、SQL Editor で手動実行してください(何度実行しても同じ結果になる書き方です)。適用前に `check:schema` で `evening_*` 以外に触れていないことを検査します。service role キーを含む `cron-evening-reminders.sql`・`evening-partner-notify-trigger.sql`・`evening-comment-notify-trigger.sql` は自動適用されません。
- **Edge Function**(`supabase/functions/`)も同様に、変更したら `supabase functions deploy <関数名>`(`send-evening-reminders` / `notify-evening-partner` / `notify-evening-comment`)で再デプロイが要ります。
- 実機での同期・共有の確認手順は [docs/device-verification.md](./docs/device-verification.md)。

### 初回のSupabase準備

[supabase/schema.sql](./supabase/schema.sql) を SQL Editor で実行する(共通表がある前提。先頭のコメント参照)。
写真用の非公開バケット `evening-photos` とそのポリシーも同じファイルで作られる。
アプリのアイコンの原本は `design/icon.svg`。差し替えたら `node scripts/generate-icons.mjs` で PNG を書き出す。

## 過去メモの取り込み(ローカル専用)

過去のメモをテストデータとして取り込むスクリプト(`scripts/import-records.mjs`)があります。データ本体は個人情報を含むので、`scripts/data/` か `*.local.json` に置いてください(どちらも `.gitignore` 済みで、コミットされません)。形式は `scripts/import-records.example.json`(架空のデータ)を参照。

```bash
# まず検証だけ(DB には書き込まない)
node scripts/import-records.mjs scripts/data/records.json you@example.com --dry-run

# 取り込み(service role key は環境変数で渡し、絶対にコミットしない)
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=xxxx \
  node scripts/import-records.mjs scripts/data/records.json you@example.com [子どもID]
```

同じユーザー・日付・子どもの記録があれば上書きするので、何度実行しても結果は同じです。
