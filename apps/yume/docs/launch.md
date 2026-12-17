# ゆめノート 公開のチェックリスト(オーナー用)

ゆめノートを本番で使えるようにする手順。**順番どおりに**行う。コードの変更は要らない(要件 §13 の 12b)。
この文書を書いた時点では、本番にはまだ何も触っていない。

前提: 要件のタスク1〜12a は `main` に入っている。ゆめノートの `schema.sql` は、手順 1 までは本番に適用されない。

## 1. DB を本番に反映する

- [ ] GitHub の Settings → Secrets and variables → Actions → **Variables** で、リポジトリ変数 `YUME_DB_DEPLOY_ENABLED` を `true` にする
- [ ] `db-deploy-production.yml` を動かす(`main` への `supabase/schema.sql`・`apps/yume/supabase/schema.sql` の変更で自動。変更がないときは、Actions から手動で実行する)
- [ ] 実行が成功したことを確認する。適用前の検査(`yume_*` 表と写真のバケット `yume-photos` 以外に触れない)が通ること
- [ ] Supabase の Table Editor に `yume_items`・`yume_item_photos`・`yume_item_links`・`yume_comments`・`yume_user_settings` があり、Storage に `yume-photos` がある

## 2. Edge Function `delete-account` をデプロイする

`delete-account` は自動デプロイされない。**これをしないと、退会してもゆめの写真の実体が消えない**(アカウントとゆめの行は消える)。

- [ ] `git checkout main && git pull` で最新にする
- [ ] リポジトリのルートで、`npx supabase functions deploy delete-account --project-ref <PROJECT_REF>` を実行する(`<PROJECT_REF>` の確かめ方・注意は `apps/asa/docs/push-notifications-setup.md` の「退会の関数」)
- [ ] デプロイできたことを確認する(Supabase の Edge Functions に `delete-account` があり、更新日時が今日)

## 3. Vercel のプロジェクトを作る

- [ ] Vercel で新しいプロジェクトを作る。名前は **`yume-note-mm`**
- [ ] つなぐリポジトリは **`mmtigers/AsaNote`**(旧 `YoruNote` につながない)
- [ ] **Root Directory は `apps/yume`**(「ルート外のファイルを含める」も有効)
- [ ] 環境変数 `NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_ANON_KEY` を、Production と Preview に入れる(ほかのノートと同じ値。ゆめノートは通知を使わないので VAPID は要らない)
- [ ] 最初のデプロイが成功したことを確認する
- [ ] 表示された本番 URL を控える(`https://yume-note-mm.vercel.app`。2026-12-17 公開。`yume-note.vercel.app` は別の人のサイト)。**あとで変えると、端末に入れた PWA が別サイト扱いになる**ので、公開の前に確定する

## 4. ログインの許可を足す

- [ ] Supabase の Authentication → URL Configuration → **Redirect URLs** に、ゆめノートの本番 URL を `https://<本番 URL>/**` の形で足す(`https://yume-note-mm.vercel.app/**`)。Site URL は変えない
- [ ] Preview でのログインも使うなら、Preview の URL(`https://yume-note-mm-*-<チーム名>.vercel.app/**`)も足す

## 5. 公開後の確認(実機で)

- [ ] 本番 URL を開き、メールでログインできる(あさノートなどと同じアカウント)
- [ ] ゆめを追加できる。写真・リンクを付けて保存できる
- [ ] 家族のいる人で、コメントを書ける。家族の画面にも見える
- [ ] 「叶った!」にできる
- [ ] 設定 → データの書き出しで、CSV・Markdown が保存できる
- [ ] ホーム画面に追加(PWA)でき、機内モードにしても前回の一覧が見られる(読むだけ。書き込みは押せない)
- [ ] 設定 → アカウントに「ログアウト」と「退会」が出る(退会は、**捨てるアカウント**で試す。あなたのゆめと写真が消え、元に戻せない)
- [ ] 退会のあと、Supabase の Storage `yume-photos` から、そのアカウントの写真が消えている(手順 2 の確認になる)

## 6. 公開してよいとき

- [ ] `docs/terms-draft.md`・`docs/privacy-policy-draft.md` の `【 】` を埋めて公開する(ゆめノートは下書きに追記済み)。公開するまで、ゆめノートを家族以外に広めない
- [ ] `docs/MONOREPO.md` の URL の行を、確定した本番 URL に直す(予定のままなら)

## 戻すとき

- 本番に出したあとで問題が出たら、Vercel の Deployments で前の版に戻す(Promote)。DB の表は、使われなくなるだけで害はない。
- DB の自動適用を止めたいときは、`YUME_DB_DEPLOY_ENABLED` を `false`(または削除)にする。
