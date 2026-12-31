#!/usr/bin/env bash
# 本番DBへの適用の前に、「人の承認」が本当に効いているかを確かめる(#710)。
#
# GitHub は、ワークフローが指定した environment が無いと、**承認者なしの environment を自動で作って素通りさせる**。
# 設定し忘れたり、後から承認者を外したりしても気づけないので、承認者が1人もいなければここで止める。
# 確かめられないとき(API の失敗など)も、適用しない側に倒す。
#
# 使い方: GH_TOKEN と GITHUB_REPOSITORY を入れて bash scripts/db/check-approval-gate.sh <environment の名前>
set -euo pipefail

name="${1:?environment の名前を渡してください}"
help="GitHub の Settings > Environments > ${name} で、Required reviewers に所有者を入れてください(手順: apps/asa/docs/SPEC.md の 8.2)。適用は中止しました。"

if ! count=$(gh api "repos/${GITHUB_REPOSITORY:?}/environments/${name}" \
  --jq '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]?] | length'); then
  echo "::error::environment「${name}」の設定を確かめられませんでした。${help}"
  exit 1
fi

if ! [[ "$count" =~ ^[1-9][0-9]*$ ]]; then
  echo "::error::environment「${name}」に承認者がいません。${help}"
  exit 1
fi

echo "environment「${name}」の承認者: ${count}人(承認済み)"
