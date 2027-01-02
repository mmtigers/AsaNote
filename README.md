# ノートシリーズ(モノレポ)

家族の毎日を記録する11個のスマホ向けアプリ(PWA)を、1つのリポジトリで開発する。
おやノート以外の10アプリは、1つの Supabase プロジェクト(DB・ログイン・家族グループ)を共有する。

**はじめて触る人・久しぶりに触る人は、[docs/README.md](docs/README.md) から読む。**

| 場所 | アプリ | 何を残すか | 仕様 |
|---|---|---|---|
| `apps/asa/` | [あさノート](apps/asa/README.md) | 登校渋りの「朝」の記録 | [SPEC](apps/asa/docs/SPEC.md) |
| `apps/yoru/` | [よるノート](apps/yoru/README.md) | 登校渋りの「夜」の記録 | [SPEC](apps/yoru/docs/SPEC.md) |
| `apps/oya/` | [おやノート](apps/oya/README.md) | 離れて暮らす両親の毎日の記録(**専用の** Supabase プロジェクト) | [SPEC](apps/oya/docs/SPEC.md) |
| `apps/sakuhin/` | [かざるノート](apps/sakuhin/README.md) | 子どもが持ち帰った作品を写真で残す | [SPEC](apps/sakuhin/docs/SPEC.md) |
| `apps/yume/` | [ゆめノート](apps/yume/README.md) | 家族で「いつかやりたいこと」を残す | [SPEC](apps/yume/docs/SPEC.md) |
| `apps/kaden/` | [かでんノート](apps/kaden/README.md) | うちの家電の働きを記録して、ありがとうを伝える | [SPEC](apps/kaden/docs/SPEC.md) |
| `apps/gohan/` | [ごはんノート](apps/gohan/README.md) | 作るたびの「ちょい変え」を残して、わが家の味を育てる | [SPEC](apps/gohan/docs/SPEC.md) |
| `apps/ie/` | [いえノート](apps/ie/README.md) | 毎年くり返す家のことを、去年の記録から段取りする | [SPEC](apps/ie/docs/SPEC.md) |
| `apps/osake/` | [お酒ノート](apps/osake/README.md) | 飲んだお酒を残して、自分の好みを知る | [SPEC](apps/osake/docs/SPEC.md) |
| `apps/eiga/` | [えいがノート](apps/eiga/README.md) | 観たい映画をためて、観たら記録する | [SPEC](apps/eiga/docs/SPEC.md) |
| `apps/tabi/` | [たびノート](apps/tabi/README.md) | 行った場所をスタンプにして残す | [SPEC](apps/tabi/docs/SPEC.md) |

公開しているか・本番 URL は、[docs/MONOREPO.md](docs/MONOREPO.md) の Vercel の表が正。

```
packages/core/ 共通コード(@note/core。日付・祝日・エラー表示・同期の部品など)
supabase/      あさノートの schema・Edge Functions・cron(共有DBの共通表の「正」。移動しない)
scripts/       CI と本番DB反映のスクリプト
.github/       CI・DB反映ワークフロー(アプリごとに分け、共通のジョブは `_app-ci.yml` などに切り出してある)
docs/          モノレポ全体の運用ドキュメント(アプリ固有の docs は apps/*/docs)
devx/          Claude Code 用の共通スキルの原本
```

Node のバージョンは [.nvmrc](.nvmrc) が正(CI の `setup-node` も、これを読む)。上げるときは `.nvmrc` だけを直す。
Vercel・`engines`・`@types/node` の major(現在 26)は、これとは別に管理している(意図的。#116)。

Vercel の設定と運用の決まりは [docs/MONOREPO.md](docs/MONOREPO.md)。

## よく使うコマンド(リポジトリのルートで)

```bash
npm ci                 # 全ワークスペースの依存を入れる(package-lock.json はルートに1つ)
npm run dev:asa        # あさノートを起動(ほかのアプリは dev:yoru のように、上の表の apps/ の後ろの名前)
npm run lint           # 全アプリの lint
npm run test           # 全アプリ・共通コードの単体テスト
```

アプリ単体のコマンド(`build` / `test:e2e` / `db:types` など)は、`apps/<app>` へ移動して実行するか、
`npm run <script> --workspace apps/<app>` で実行する。

## 開発の管理(dev-hub)

このリポジトリが動く場所、起動・反映・再開の手順の要点、使うWebサービス、鍵の名前と置き場所は、非公開の管理用リポジトリ [dev-hub の AsaNote の頁](https://github.com/mmtigers/dev-hub/blob/main/docs/repos/AsaNote.md) にまとめている。リポジトリをまたぐことは dev-hub が正。このリポジトリの中の細かい手順は、これまでどおりここの文書が正。
