# ゆめノート 〜いつかやりたいこと〜

家族で「いつかやりたいこと」(子どもが大きくなったらディズニー、ボーナスで買いたいもの、60歳になったらしたいこと、老後の暮らし…)を
メモして、時期が来たら思い出せる、家族向けのスマホアプリ(PWA)。

> 状態: 土台のみ(要件 §13 のタスク3)。DB・ログインは、これから作る。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- 構成の決定: [docs/adr/0001-architecture.md](docs/adr/0001-architecture.md)
- 見た目のモック: [docs/mock.html](docs/mock.html)(ブラウザで開くと操作できる)
- DB・ログインは、あさノート・よるノート・さくひんノートと同じ Supabase プロジェクトを使う(`yume_` 表。共通表は変えない)

## コマンド(このディレクトリで)

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド
npm run lint
npm run test           # 単体テスト(Vitest)
npm run test:e2e       # E2E(Playwright。先に npm run build が要る)
node scripts/generate-icons.mjs   # design/icon.svg からアイコンの PNG を書き出す(sharp が要る)
```

依存の導入はリポジトリのルートで `npm ci`(package-lock.json はルートに1つ)。

## 更新履歴

`src/data/releases.ts` に新しい順で書く。ユーザーに見える変更を入れるときは追加して、`package.json` /
`package-lock.json` の version も同じ値に上げる(CI の Release notes check が検査する。ほかのアプリと同じ)。
