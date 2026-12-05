"use client"; // エラーバウンダリはClient Componentである必要がある

import { ErrorView } from "@note/core/components/ErrorView";

// ルートセグメントで発生した想定外のランタイムエラーの画面。文言は core の ErrorView の既定(「記録はこの端末に保存されている」)が
// このアプリには合わないため、差し替える。エラーの送信(client_errors)は、ログインを足すとき(ClientErrorReporter を layout.tsx に置くとき)に合わせて app を渡す。
// Next 16 の error.tsx の prop は `retry`(`reset` ではない)。
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <ErrorView
      error={error}
      retry={retry}
      size="base"
      message="画面の表示中に問題が起きました。「やり直す」を押すと、元に戻ることがあります。"
    />
  );
}
