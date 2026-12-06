#!/usr/bin/env bash
# Vercel の「Ignored Build Step」。各アプリの vercel.json の ignoreCommand から呼ぶ(例: bash ../../scripts/vercel-ignore-build.sh apps/asa)。
#
# このリポジトリは、1つの push で、アプリごとの Vercel プロジェクト(asa-note・yoru-note・sakuhin-note ほか)が
# それぞれデプロイを始める。無料枠は1日100デプロイなので、そのアプリに関係のない変更ではビルドを飛ばす。
#
# 終了コード(Vercel の決まり): 0 = ビルドを飛ばす / 1 = ビルドする。
# 迷ったら必ずビルドする(飛ばして古い画面が残るより、余分にビルドするほうが安全)。
#
# 前回ビルドに成功したコミット(VERCEL_GIT_PREVIOUS_SHA)と今のコミットを比べる。
# 1回の push に複数コミットがあっても、間の変更を取りこぼさない。前回のコミットが無い・取得できないときはビルドする。
#
# 関係がある範囲: そのアプリ・共通コード(packages)・ビルドが使うスクリプト(scripts)・依存の定義(ルートの package.json / lock)・Node の版。
# supabase/(DB)は、Vercel のビルドに入らないので含めない。
set -u

app="${1:-}"
if [ -z "$app" ]; then
  echo "ignore-build: アプリのパスが渡されていないので、ビルドします" >&2
  exit 1
fi

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "ignore-build: リポジトリのルートが分からないので、ビルドします" >&2; exit 1; }

base="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$base" ] || ! git cat-file -e "${base}^{commit}" 2>/dev/null; then
  echo "ignore-build: 比べる前回のコミットが無いので、ビルドします" >&2
  exit 1
fi

if git diff --quiet "$base" HEAD -- "$app" packages scripts package.json package-lock.json .nvmrc; then
  echo "ignore-build: $app に関係する変更が無いので、ビルドを飛ばします" >&2
  exit 0
fi

echo "ignore-build: $app に関係する変更があるので、ビルドします" >&2
exit 1
