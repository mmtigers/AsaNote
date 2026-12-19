"use client"; // エラーバウンダリはClient Componentである必要がある

import { ErrorView } from "@note/core/platform/components/ErrorView";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";

// ルートセグメントで発生した想定外のランタイムエラーの画面。文言は core の ErrorView の既定(「記録はこの端末に保存されている」)が
// このアプリには合わないため、差し替える。エラーは client_errors へも送る(送り先は appConfig.ts の CLIENT_ERROR_APP。#485)。
// Next 16 の error.tsx の prop は `retry`(`reset` ではない)。
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <ErrorView
      error={error}
      retry={retry}
      app={CLIENT_ERROR_APP}
      appVersion={releases[0]?.version}
      size="base"
      message="画面の表示中に問題が起きました。「やり直す」を押すと、元に戻ることがあります。"
    />
  );
}
