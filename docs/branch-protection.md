# main を守る設定と、緊急時の戻し方

最終更新: 2027-01-02。GitHub の設定を変えたら、同じ日にここも直す。

`main` はルールセット `protect-main` で守っている(削除の禁止・強制 push の禁止・必須チェック2つ)。
2027-01-02 に所有者が、**管理者もチェックを飛ばせないようにする**と決めた(#712)。開発AIは所有者の権限で動くので、
管理者を例外にすると歯止めが無くなるため。本番DBへの適用は、別に所有者の承認で止まる([SPEC 8.2](../apps/asa/docs/SPEC.md)、#710)。

## 設定する(1回だけ。所有者が画面で行う)

1. リポジトリの **Settings → Rules → Rulesets → `protect-main`** を開く
2. **Bypass list** の「Repository admin」を削除する
3. 画面の下の **Save changes** を押す

元に戻すまで、チェックが通っていない変更は、所有者もAIも `main` に入れられない。

## 緊急時に、一時的に迂回する

**先に、迂回しなくて済まないかを見る。**

- チェックがたまたま落ちた → Actions の画面で「Re-run failed jobs」
- 本番のアプリが壊れた → Vercel の Deployments で、一つ前の本番に戻す(Instant Rollback)。マージは要らない
- チェックが起動しない → PR がドラフトなら ready にする。起動条件(`paths`)の漏れなら下の手順

それでも要るときだけ、**所有者が**画面で行う。AIに設定を変えさせない。

1. 上の画面の **Bypass list** で「Add bypass」→「Repository admin」を足し、「For pull requests only」を選んで保存する
   (`main` への直接の push は、緊急時も許さない)
2. 該当の PR をマージする
3. **すぐに**「Repository admin」を消して保存する
4. 何を・なぜ迂回したかを、その PR のコメントに残す

## 気をつけること

- 必須チェックの名前は `lint-build-test / lint-build-test` と `db-types-check / Supabase type drift check`。
  ワークフローのジョブ名を変えると、チェックが永遠に「待ち」になり、どの PR もマージできなくなる
- 必須チェックが**起動しない** PR も、マージできない。リポジトリ直下にフォルダやファイルを足したら、`ci.yml` の `paths` に入れる
  (`apps/asa/src/lib/ci-workflow.test.ts` が検査する)
