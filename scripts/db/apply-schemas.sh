#!/usr/bin/env bash
# 本番DBへ schema.sql を適用する(#360)。db-deploy-production.yml が、deploy-plan.mjs の結果(target の id)を渡して呼ぶ。
#   SUPABASE_DB_URL=... bash scripts/db/apply-schemas.sh <id>...      id: root / yoru / sakuhin / yume / gohan / ie / kaden / osake / eiga / tabi
# - **適用の順は、引数の順に依らず、常に 正(root) → yoru → sakuhin → yume → gohan → ie → kaden → osake → eiga → tabi**。アプリの schema は共通表を前提にするため。
# - 適用の前に、アプリの schema が自分の表だけに触れることを、対象のすべてについて検査する(1つでも違反なら、何も適用しない)。
# - 各ファイルは --single-transaction(失敗時は何も適用しない)・ON_ERROR_STOP(途中で失敗したら後続を流さない)で流す。
#   あるファイルが失敗したら、以降(依存するアプリ)は流さずに止まる。
# 作業ディレクトリはリポジトリのルート。SUPABASE_DB_URL は Session pooler の接続文字列(Actions のランナーは IPv4 のみで、direct は IPv6)。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

# id|schema|安全検査の対象(root は検査なし。共通表の正そのもの)。deploy-plan.mjs の TARGETS と同じ順・同じパス(テストで照合)。
ORDER=(
  "root|supabase/schema.sql|"
  "yoru|apps/yoru/supabase/schema.sql|yoru"
  "sakuhin|apps/sakuhin/supabase/schema.sql|sakuhin"
  "yume|apps/yume/supabase/schema.sql|yume"
  "gohan|apps/gohan/supabase/schema.sql|gohan"
  "ie|apps/ie/supabase/schema.sql|ie"
  "kaden|apps/kaden/supabase/schema.sql|kaden"
  "osake|apps/osake/supabase/schema.sql|osake"
  "eiga|apps/eiga/supabase/schema.sql|eiga"
  "tabi|apps/tabi/supabase/schema.sql|tabi"
)

if [ "$#" -eq 0 ]; then
  echo "適用する対象がありません。何もしません。"
  exit 0
fi

for want in "$@"; do
  found=0
  for entry in "${ORDER[@]}"; do [ "${entry%%|*}" = "$want" ] && found=1; done
  if [ "$found" -eq 0 ]; then
    echo "::error::知らない対象です: $want(root / yoru / sakuhin / yume / gohan / ie / kaden / osake / eiga / tabi)" >&2
    exit 1
  fi
done

# 未設定のまま「成功した」ように見えるのが一番危ないので、先に落とす。
if [ -z "${SUPABASE_DB_URL:-}" ]; then
  echo "::error::SUPABASE_DB_URL が未設定です。リポジトリの Settings > Secrets and variables > Actions に、SupabaseのSession poolerの接続文字列(パスワード込み)を登録してください。" >&2
  exit 1
fi

selected=()
for entry in "${ORDER[@]}"; do
  id="${entry%%|*}"
  for want in "$@"; do
    if [ "$want" = "$id" ]; then selected+=("$entry"); break; fi
  done
done

# 1. 安全検査(何も適用する前に、全部)
for entry in "${selected[@]}"; do
  IFS='|' read -r id file safety <<<"$entry"
  if [ -n "$safety" ]; then
    echo "検査: $id($file)が、自分の表・関数だけに触れること"
    node scripts/db/check-schema-safety.mjs "$safety" "$file"
  fi
done

# 2. 適用(正 → yoru → sakuhin → yume → gohan → ie → kaden → osake → eiga → tabi)
for entry in "${selected[@]}"; do
  IFS='|' read -r id file _ <<<"$entry"
  echo "適用: $id($file)"
  psql "$SUPABASE_DB_URL" --set ON_ERROR_STOP=1 --single-transaction --file "$file"
done
echo "完了: $(printf '%s ' "${selected[@]%%|*}")"
