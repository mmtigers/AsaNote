@AGENTS.md

## Claude Code だけの補足

ルールの正本は `AGENTS.md`。ここには、Claude Code でしか使わないことだけを書く。

- 共通スキル(`repo-survey` / `issue-fix` / `verify-handoff`)の原本は `devx/skills/`。個人環境へは `devx/install.sh` で入れる(既存は上書きしない)。詳細は `devx/README.md`。
- スキルを入れた環境では、検証を `bash ~/.claude/skills/verify-handoff/verify.sh --keep-going` でも流せる(中身は `devx/skills/` と同じ)。
