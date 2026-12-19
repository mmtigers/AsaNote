"use client";

import { useEffect, useState } from "react";
import { reportClientError } from "@note/core/platform/clientErrors";
import { releases } from "@/data/releases";
import { checkLocalDb, type LocalDbHealth } from "@/lib/db/localDb";

// 端末内のデータベースが開けないとき、その原因を画面に出す。
export function LocalDbNotice() {
  const [health, setHealth] = useState<LocalDbHealth | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void checkLocalDb().then((h) => {
      if (!cancelled) setHealth(h);
      // 画面に出すだけでは開発側に届かないので、原因(エラー名・文言)を client_errors へも送る。
      if (!h.ok) {
        reportClientError("yoru", "local-db", Object.assign(new Error(h.message), { name: h.name }), releases[0]?.version);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!health || health.ok || dismissed) return null;
  // 対処を先に書き、例外名と原文は「詳細を見る」に畳む(#523)。閉じられるようにする。
  return (
    <div role="alert" className="fixed inset-x-4 top-4 z-50 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <p className="font-bold">この端末では記録を保存する領域が使えません</p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="-m-2 inline-flex min-h-11 flex-none items-center px-2 text-xs text-[var(--sub)] underline underline-offset-2"
        >
          閉じる
        </button>
      </div>
      <p className="mt-1 text-[var(--sub)]">
        シークレットモードでないか、Chromeのサイトデータが許可されているか、端末の空き容量を確認してください。
      </p>
      <details className="mt-2 text-[var(--sub)]">
        <summary className="cursor-pointer">詳細を見る</summary>
        <p className="mt-1 break-all font-mono">
          {health.name}: {health.message}
        </p>
      </details>
    </div>
  );
}
