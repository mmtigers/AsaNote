#!/usr/bin/env bash
# よるノートの DB の権限テスト(`npm run test:db`。#491)。中身は共通の scripts/db/test-db.sh(#366)。
exec bash "$(dirname "$0")/../../../scripts/db/test-db.sh" yoru 54344 --common
