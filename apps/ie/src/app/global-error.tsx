"use client"; // エラーバウンダリはClient Componentである必要がある

import { GlobalErrorView, type GlobalErrorPalette } from "@note/core/platform/components/GlobalErrorView";
import { releases } from "@/data/releases";
import { APP_NAME, CLIENT_ERROR_APP } from "@/lib/appConfig";

// ルートレイアウト自身でエラーが起きたときの最後の砦。画面と報告(client_errors)は core の GlobalErrorView(#366・#485)。
// globals.css が読み込まれないので、配色はここに持つ(globals.css と同じ値を最小限だけ複製している。色を変えるときは両方直すこと)。
// ダークモードでも明るい表示なので、暗い表示の配色は渡さない(docs/SPEC.md G6)。
// prop は `retry` であって `reset` ではない(Next 16)。
const LIGHT: GlobalErrorPalette = { bg: "#fff8ea", surface: "#fff1d9", ink: "#3b2414", sub: "#8a6a52", accent: "#f2600c", accentInk: "#ffffff" };

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <GlobalErrorView
      error={error}
      retry={retry}
      appName={APP_NAME}
      app={CLIENT_ERROR_APP}
      appVersion={releases[0]?.version}
      light={LIGHT}
      size="base"
      message="アプリの読み込み中に問題が起きました。「やり直す」を押すと、元に戻ることがあります。"
    />
  );
}
