# たびノート 〜うちのスタンプ帳〜

行った場所を**スタンプにして残す**、家族で使うスマホ向けアプリ(PWA)。ノートシリーズの1つ。表は「行った場所の記録と、行った都道府県の地図」、裏は「家族のスタンプ帳」(見た目のトーンだけ)。

> 状態: 公開しているか・本番 URL は [docs/MONOREPO.md](../../docs/MONOREPO.md) の表、実装の状況は [docs/SPEC.md](docs/SPEC.md) と更新履歴([src/data/releases.ts](src/data/releases.ts))が正。 本番DBへの適用は、リポジトリ変数 `TABI_DB_DEPLOY_ENABLED` で有効にする。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- DB・ログインは、ほかのノートと同じ Supabase プロジェクトを使う(`tabi_` 表。共通表は変えない)
- DB の定義: [supabase/schema.sql](supabase/schema.sql)

## コマンド(このディレクトリで)

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド
npm run lint
npm run test           # 単体テスト(Vitest)
npm run test:e2e       # E2E(Playwright。先に npm run build が要る)
npm run test:db        # DB の権限のテスト(要 Docker か DB_URL)
npm run db:types       # supabase/schema.sql から型を作り直す(要 Docker)
```

## 公開の手順(オーナーの作業)

1. Vercel に新しいプロジェクト `tabi-note` を作る(Root Directory `apps/tabi`)。環境変数 `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` を、ほかのノートと同じ値で入れる。
2. Supabase の Redirect URLs に、本番の URL(と preview の URL)を足す。
3. リポジトリ変数 `TABI_DB_DEPLOY_ENABLED=true` を足す(本番DBへ `tabi_` 表が適用される)。
4. 場所の検索(Google の Places API(New))を使うには、Google Cloud でキーを作り、Vercel の環境変数 `GOOGLE_PLACES_API_KEY`(**サーバーだけ**。`NEXT_PUBLIC_` を付けない)に入れる。キーには API の種類(Places API(New))とサーバーの制限を付け、予算のアラートを設定する。未設定のあいだは、検索は使えず、名前と都道府県を手で入れる形になる。
