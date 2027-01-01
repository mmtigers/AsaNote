# モノレポへの切り替えの手順(済み)

> 2026年10月に、あさノートの本番の Vercel を `apps/asa` へ切り替えたときの手順。**済んだもの**で、いまの決まりではない
> (いまの決まりは [MONOREPO.md](../MONOREPO.md))。2027-01-01 に MONOREPO.md から移した(#719)。

## Vercel の設定(あさノート・本番切り替え時)

プロジェクトの Settings で:

1. **Root Directory** を `apps/asa` にする。
2. **Include source files outside of the Root Directory in the Build Step** を有効のままにする(既定は有効)。
   Phase 1 で `packages/core` を使う時に必須。
3. Install Command は既定(`npm install`。ルートの lock を使う)のままで良い。Build Command も既定。
4. 環境変数・ドメインは変更不要。

## 切り替えの順序

1. PR のプレビュー(Vercel の Preview)が、Root Directory 変更前は**失敗する**のは想定どおり。
2. 立ち会える時間に、Vercel の Root Directory を `apps/asa` に変更する。
3. **直後に** PR を `main` へマージする(変更〜マージの間に `main` のビルドが走ると、旧構成の `main` が失敗する)。
4. 本番デプロイの成功と、画面・同期の動作を確認する。

ビルドが失敗しても、公開中の本番(直前の成功デプロイ)は置き換わらない(Vercel の通常の挙動)。

## 切り戻し

1. GitHub で、この変更のマージコミットを revert する PR を `main` へ入れる(旧構成に戻る)。
2. Vercel の Root Directory を空(リポジトリのルート)に戻す。
3. 急ぐ場合は、Vercel の Deployments から直前の成功デプロイを **Promote to Production**(即時に戻せる)。
