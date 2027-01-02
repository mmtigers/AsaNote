# ドキュメントの入口

最終更新: 2027-01-01(対象ブランチ `main`)。文書を足す・移す・やめるときに、この表も直す。

## 久しぶりに触るときの順番

1. [ルートの README](../README.md) — どんなアプリがあるか、起動の仕方
2. [監査レポートの 2 章](AUDIT_REPORT.md#2-現在の構造) — 構造の図
3. [AGENTS.md](../AGENTS.md) — 検証の仕方、マージの決まり、本番に自動で反映されるもの
4. 触るアプリの `apps/<app>/docs/SPEC.md`(要件・画面・データ・判断の理由)
5. [保守チェックリスト](MAINTENANCE_CHECKLIST.md) — 変更の前後にすること

[MONOREPO.md](MONOREPO.md) は長いので、頭から読まず、CI・共通コード・複数行の保存など、要る節だけ読む。

## どれが正か

食い違いを見つけたら、左の「正」に合わせて右を直す。

| 知りたいこと | 正 | 説明・写し |
|---|---|---|
| 要件・画面・仕様の判断 | `apps/<app>/docs/SPEC.md` | アプリの README、`mock.html`(作る前の見本) |
| 実際の動き | ソースコードとテスト | SPEC |
| DB の構造(共通の表) | [supabase/schema.sql](../supabase/schema.sql) | 生成した型 `shared.types.ts` |
| DB の構造(アプリの表) | `apps/<app>/supabase/schema.sql` | 生成した型 `database.types.ts` |
| 公開しているか・本番 URL | [MONOREPO.md](MONOREPO.md) の Vercel の表 | |
| 手で反映するもの(Edge Function・cron)の、本番の版 | [manual-deploys.md](manual-deploys.md) | |
| 何が入った版か | `apps/<app>/src/data/releases.ts` | |
| 検証の順番 | `.github/workflows/_app-ci.yml` | `.claude/verify.steps`(手で合わせる) |
| オフライン同期の決まり | [あさノートの SPEC §7](../apps/asa/docs/SPEC.md) | よるノートも同じ |

## 作業ごとの手順

| すること | 文書 |
|---|---|
| アプリを足す | [NEW_APP.md](NEW_APP.md) |
| 本番DBの控えを取る・戻す | [backup-restore.md](backup-restore.md)(おやノートは [専用の文書](../apps/oya/docs/backup.md)) |
| 通知・Edge Function・cron(手で反映) | [あさノート](../apps/asa/docs/push-notifications-setup.md)・[よるノート](../apps/yoru/docs/push-notifications-setup.md) |
| `main` を守る設定・緊急時の戻し方 | [branch-protection.md](branch-protection.md) |
| 手で反映したあとの記録 | [manual-deploys.md](manual-deploys.md) |
| 写真の後片づけ | [storage-cleanup.md](storage-cleanup.md) |
| 古いグループ・ログの片づけ | [group-cleanup.md](group-cleanup.md)・[log-retention.md](log-retention.md) |
| 定期タスク(AI が決まった時刻に動くもの)を変える | [routines.md](routines.md) |
| 使われ方を調べる | [analytics-queries.md](analytics-queries.md) |

## 設計の記録と下書き

- アプリの間のログインの引き継ぎ: [session-handoff-design.md](session-handoff-design.md)
- まだ決めていないもの: [billing-design.md](billing-design.md)(課金)・[mobile-app-considerations.md](mobile-app-considerations.md)(アプリ化)・[terms-draft.md](terms-draft.md)・[privacy-policy-draft.md](privacy-policy-draft.md)
- 判断の記録(ADR): [おやノート](../apps/oya/docs/adr/0001-architecture.md)・[ゆめノート](../apps/yume/docs/adr/0001-architecture.md)。ほかのアプリは SPEC の「判断」の章
- 過去の整理の記録: [triage/](triage/DECISIONS-2026-10-19.md)(その日の時点のもの)・[history/monorepo-switch.md](history/monorepo-switch.md)(済んだ切り替えの手順)

## 状態の記録

[AUDIT_REPORT.md](AUDIT_REPORT.md)(最新の監査)・[IMPROVEMENT_ROADMAP.md](IMPROVEMENT_ROADMAP.md)(残っていること)
