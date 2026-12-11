# ゆめノート 〜いつかやりたいこと〜

家族で「いつかやりたいこと」(子どもが大きくなったらディズニー、ボーナスで買いたいもの、60歳になったらしたいこと、老後の暮らし…)を
メモして、時期が来たら思い出せる、家族向けのスマホアプリ(PWA)。

> 状態: 土台・DB・ログインと設定・ゆめの一覧と追加・編集・削除・写真とリンク・叶った・コメント・書き出し・端末への控え・退会の欄(要件 §13 のタスク3〜12a)。公開の手順書(`docs/launch.md`)まで。公開そのものはオーナーの作業。本番DBへの適用は未稼働(`YUME_DB_DEPLOY_ENABLED`)。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- 公開の手順(オーナー用): [docs/launch.md](docs/launch.md)
- 構成の決定: [docs/adr/0001-architecture.md](docs/adr/0001-architecture.md)
- 見た目のモック: [docs/mock.html](docs/mock.html)(ブラウザで開くと操作できる)
- DB・ログインは、あさノート・よるノート・かざるノートと同じ Supabase プロジェクトを使う(`yume_` 表。共通表は変えない)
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
npm run check:schema   # schema.sql が yume_* 以外に触れていないかの検査(単体テストにも含まれる)
node scripts/generate-icons.mjs   # design/icon.svg からアイコンの PNG を書き出す(sharp が要る)
```

依存の導入はリポジトリのルートで `npm ci`(package-lock.json はルートに1つ)。

## 更新履歴

`src/data/releases.ts` に新しい順で書く。ユーザーに見える変更を入れるときは追加して、`package.json` /
`package-lock.json` の version も同じ値に上げる(CI の Release notes check が検査する。ほかのアプリと同じ)。
