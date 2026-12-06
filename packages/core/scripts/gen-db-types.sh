#!/usr/bin/env bash
# ルートの supabase/schema.sql(共通表の正)の変更を、src/platform/db/shared.types.ts へ反映する(#363)。
# Docker でコンテナ内 Postgres を一時的に起動し、supabase gen types typescript(要 Docker)で型を再生成する。
# CI(ci-core.yml の db-types-check)も同じ順で適用して、ずれを検出する。
#
# 適用する順: スタブ(auth) → 共通表の正(ルートの supabase/schema.sql)。あさノートの型(apps/asa)と同じ入力。
# 生成結果にはあさノートの表も入る。core が使う表だけに絞るのは src/platform/db/shared.ts。
set -euo pipefail

cd "$(dirname "$0")/.."
SUPABASE_DIR="../../supabase"

CONTAINER_NAME="core-db-types-gen"
PORT=54337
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
until psql "$DB_URL" -c "select 1" >/dev/null 2>&1; do
  sleep 1
done

psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$SUPABASE_DIR/ci/auth-stub.sql"
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$SUPABASE_DIR/schema.sql"

# 版は CI(_db-types-check.yml の setup-cli)と同じものに固定する(違う版だと出力の形が変わり、型ずれと判定される)。上げるときは CI と全アプリの scripts/gen-db-types.sh を一緒に上げる。
npx -y supabase@2.117.0 gen types typescript --db-url "$DB_URL" > src/platform/db/shared.types.ts

echo "src/platform/db/shared.types.ts を更新しました。"
