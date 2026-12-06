#!/usr/bin/env bash
# supabase/schema.sql の変更を src/lib/db/database.types.ts へ反映する。
# Docker でコンテナ内 Postgres を一時的に起動し、supabase gen types typescript(要 Docker)で
# 型を再生成する。CI の db-types-check ジョブ(.github/workflows/ci-yoru.yml)も同じ順で適用して、ずれを検出する。
#
# 適用する順: スタブ(auth・storage・ロール。ルートの supabase/ci/auth-stub.sql) → 共通表の正(ルートの supabase/schema.sql) → よるノートの schema.sql。
# 共通表(groups / children など)もあさノートの定義そのものを使うので、共通表の列が変わると、ここの型も変わる(#362)。
set -euo pipefail

cd "$(dirname "$0")/.."

CONTAINER_NAME="yorunote-db-types-gen"
PORT=54330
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
until docker exec "$CONTAINER_NAME" pg_isready -U postgres >/dev/null 2>&1; do
  sleep 1
done

psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f ../../supabase/ci/auth-stub.sql
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f ../../supabase/schema.sql
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f supabase/schema.sql

# 版は CI(_db-types-check.yml の setup-cli)と同じものに固定する(違う版だと出力の形が変わり、型ずれと判定される)。上げるときは CI と全アプリの scripts/gen-db-types.sh を一緒に上げる。
npx -y supabase@2.117.0 gen types typescript --db-url "$DB_URL" > src/lib/db/database.types.ts

echo "src/lib/db/database.types.ts を更新しました。"
