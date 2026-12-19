#!/usr/bin/env bash
# 共通表の正(ルートの supabase/schema.sql)の DB の権限テスト(`npm run test:db`。#491)。中身は共通の scripts/db/test-db.sh(#366)。
# テストの本体はルートの supabase/tests/rls.test.sql。
exec bash "$(dirname "$0")/../../../scripts/db/test-db.sh" asa 54343 --root
