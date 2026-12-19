#!/usr/bin/env bash
# アプリの DB(supabase/schema.sql)の権限(RLS・列の権限・Storage・トリガー・RPC)のテストを、素の Postgres で実行する(#366)。
# おや・さくひん・ゆめのスクリプトが同じ手順だったので、ここへまとめた。各アプリの scripts/test-db.sh はこれを呼ぶだけ。
#   bash ../../scripts/db/test-db.sh <アプリ名> <ローカル実行時のポート> [--common | --root]
#     --common: 共通表の正(ルートの supabase/schema.sql)を、アプリの schema.sql の前に適用する(さくひん・ゆめ)。
#     --root:   アプリの schema.sql の代わりに、共通表の正そのもの(ルートの supabase/schema.sql)を検査する。
#               テストはルートの supabase/tests/rls.test.sql(あさノート。共通表の正を持つのがあさノートのため。#491)。
# 作業ディレクトリは apps/<アプリ>(各アプリの `npm run test:db` がそうなる)。
# DB_URL を渡すと、その(空の)DB に対して実行する(CI はサービスコンテナの Postgres を渡す)。
# 渡さなければ、Docker で Postgres 16 を一時的に起動して実行する(要 Docker)。
#
# 適用する順: スタブ(auth・storage・ロール) → (--common なら)共通表の正 → アプリの schema.sql(--root なら共通表の正)を2回
# (何度流しても同じ結果になることの確認) → テスト。
# テストは1つのトランザクションで実行して rollback するので、DB に何も残さない。
set -euo pipefail

APP="${1:?使い方: test-db.sh <アプリ名> <ポート> [--common | --root]}"
PORT="${2:?使い方: test-db.sh <アプリ名> <ポート> [--common | --root]}"
COMMON="${3:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

cd "$ROOT/apps/$APP"

# 検査する schema.sql とテストの置き場所。--root なら共通表の正(ルートの supabase/)。
if [ "$COMMON" = "--root" ]; then
  SUPABASE_DIR="$ROOT/supabase"
else
  SUPABASE_DIR="supabase"
fi

if [ -z "${DB_URL:-}" ]; then
  CONTAINER_NAME="${APP}note-db-test"
  DB_URL="postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres"

  cleanup() {
    docker stop "$CONTAINER_NAME" >/dev/null 2>&1 || true
  }
  trap cleanup EXIT

  docker run -d --rm --name "$CONTAINER_NAME" \
    -e POSTGRES_PASSWORD=postgres \
    -p "${PORT}:5432" \
    postgres:16 >/dev/null

  echo "Postgresの起動を待っています..."
  # コンテナの初期化中は一時的なサーバーが動くため、pg_isready だけでは早すぎることがある。TCP で実際に繋がるまで待つ。
  until psql "$DB_URL" -c "select 1" >/dev/null 2>&1; do
    sleep 1
  done
fi

export PGOPTIONS="-c client_min_messages=warning"
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/ci/supabase-stub.sql"
if [ "$COMMON" = "--common" ]; then
  psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/schema.sql"
fi
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$SUPABASE_DIR/schema.sql"
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$SUPABASE_DIR/schema.sql"
PGOPTIONS="" psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$SUPABASE_DIR/tests/rls.test.sql"
