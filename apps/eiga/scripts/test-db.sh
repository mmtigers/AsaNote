#!/usr/bin/env bash
# えいがノートの DB の権限テスト(`npm run test:db`)。中身は共通の scripts/db/test-db.sh(#366)。
exec bash "$(dirname "$0")/../../../scripts/db/test-db.sh" eiga 54341 --common
