# お酒ノート 〜わたしの好きな一杯〜

飲んだお酒を1杯ずつ残して、**自分の好みが見えてくる**スマホ向けアプリ(PWA)。ノートシリーズの1つ。表は「飲んだお酒の記録と好みの地図」、裏は「夜のバーカウンター」(見た目のトーンだけ)。

> 状態: 公開しているか・本番 URL は [docs/MONOREPO.md](../../docs/MONOREPO.md) の表、実装の状況は [docs/SPEC.md](docs/SPEC.md) と更新履歴([src/data/releases.ts](src/data/releases.ts))が正。 本番DBへの適用は、リポジトリ変数 `OSAKE_DB_DEPLOY_ENABLED` で有効にする。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- 見た目のモック: [docs/mock.html](docs/mock.html)(ブラウザで開くと操作できる)
- DB・ログインは、ほかのノートと同じ Supabase プロジェクトを使う(`osake_` 表。共通表は変えない)
- DB の定義: [supabase/schema.sql](supabase/schema.sql)

## コマンド(このディレクトリで)

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド
npm run lint
npm run test           # 単体テスト(Vitest)
npm run test:e2e       # E2E(Playwright。先に npm run build が要る)
npm run db:types       # supabase/schema.sql から型を作り直す(要 Docker)
npm run check:schema   # schema.sql が osake_* 以外に触れていないかの検査
node scripts/generate-icons.mjs   # design/icon.svg からアイコンの PNG を書き出す
```

依存の導入はリポジトリのルートで `npm ci`(package-lock.json はルートに1つ)。

## 更新履歴

`src/data/releases.ts` に新しい順で書く。ユーザーに見える変更を入れるときは追加して、`package.json` /
`package-lock.json` の version も同じ値に上げる(CI の Release notes check が検査する。ほかのアプリと同じ)。

## 公開の手順(オーナーの手作業。docs/NEW_APP.md §5)

1. Vercel のプロジェクト `osake-note-mm` を作る(Root Directory `apps/osake`、「ルート外のファイルを含める」を有効、つなぐのは `mmtigers/AsaNote`)。本番 URL は `osake-note-mm.vercel.app`(2026-12-17 公開。`osake-note.vercel.app` は別の人のサイト。あとで変えると端末の PWA が別サイト扱いになる)。
2. 環境変数(Production と Preview): `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`(ほかのノートと同じ値)。
3. Supabase の Authentication → URL Configuration → Redirect URLs に、本番 URL(`https://osake-note-mm.vercel.app/**`)を登録する。
4. このブランチのマージで、共通表の `client_errors` の制約(`app` に 'osake' を許す)が本番 DB に自動適用される。
5. リポジトリ変数 `OSAKE_DB_DEPLOY_ENABLED=true` にして、`db-deploy-production.yml` を手動実行(対象 `osake`)。
6. 本番 URL が決まったら、`docs/MONOREPO.md` の表と `packages/core/src/platform/noteApps.ts` に書く。
