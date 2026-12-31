# ごはんノート 〜わが家の味を育てる〜

作るたびの「ちょい変え」を残して、わが家の味を育てる、家族向けのスマホアプリ(PWA)。
よく作る料理20品が最初から図鑑に並び、記録するたびに版(v1, v2…)と「うちの味」(定番)が育つ。

> 状態: 公開しているか・本番 URL は [docs/MONOREPO.md](../../docs/MONOREPO.md) の表、実装の状況は [docs/SPEC.md](docs/SPEC.md) と更新履歴([src/data/releases.ts](src/data/releases.ts))が正。 本番DBへの適用は、リポジトリ変数 `GOHAN_DB_DEPLOY_ENABLED` で有効にする。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- 見た目のモック: [docs/mock.html](docs/mock.html)(ブラウザで開くと操作できる)
- DB・ログインは、あさノート・よるノート・かざるノート・ゆめノートと同じ Supabase プロジェクトを使う(`gohan_` 表。共通表は変えない)
- DB の定義: [supabase/schema.sql](supabase/schema.sql)(本番へは `db-deploy-production.yml` が適用。権限のテストは [supabase/tests/rls.test.sql](supabase/tests/rls.test.sql))

## コマンド(このディレクトリで)

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド
npm run lint
npm run test           # 単体テスト(Vitest)
npm run test:e2e       # E2E(Playwright。先に npm run build が要る)
npm run db:types       # supabase/schema.sql から型を作り直す(要 Docker。ルートの supabase/schema.sql を変えたときも)
npm run test:db        # DB の権限(RLS・Storage・トリガー)のテスト(要 Docker、または DB_URL)
npm run check:schema   # schema.sql が gohan_* 以外に触れていないかの検査
node scripts/generate-icons.mjs   # design/icon.svg からアイコンの PNG を書き出す(sharp が要る)
```

依存の導入はリポジトリのルートで `npm ci`(package-lock.json はルートに1つ)。

## 更新履歴

`src/data/releases.ts` に新しい順で書く。ユーザーに見える変更を入れるときは追加して、`package.json` /
`package-lock.json` の version も同じ値に上げる(CI の Release notes check が検査する。ほかのアプリと同じ)。

## 公開の前に(オーナーの手作業。docs/NEW_APP.md §5)

1. Vercel のプロジェクト `gohan-note` を作る(Root Directory `apps/gohan`、「ルート外のファイルを含める」を有効、つなぐのは `mmtigers/AsaNote`)。
2. 環境変数(Production と Preview): `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`(ほかのノートと同じ値)。
3. Supabase の Authentication → URL Configuration → Redirect URLs に、本番 URL(`https://<host>/**`)を登録する。
4. リポジトリ変数 `GOHAN_DB_DEPLOY_ENABLED=true` にして、`db-deploy-production.yml` を手動実行(対象 `gohan`)。
5. 退会の Edge Function(`delete-account`)を再デプロイする(ごはんノートの写真も消すようにしたため)。
6. 本番 URL が決まったら、`docs/MONOREPO.md` の表と `packages/core/src/platform/noteApps.ts` に書く。
