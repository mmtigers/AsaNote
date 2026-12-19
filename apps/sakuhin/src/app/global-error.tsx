"use client"; // エラーバウンダリはClient Componentである必要がある

import { GlobalErrorView, type GlobalErrorPalette } from "@note/core/platform/components/GlobalErrorView";
import { releases } from "@/data/releases";
import { APP_NAME, CLIENT_ERROR_APP } from "@/lib/appConfig";

// ルートレイアウト自身でエラーが起きたときの最後の砦。画面と報告(client_errors)は core の GlobalErrorView(#366・#485)。
// globals.css が読み込まれないので、配色はここに持つ(globals.css と同じ値を最小限だけ複製している。色を変えるときは両方直すこと)。
// prop は `retry` であって `reset` ではない(Next 16)。
const LIGHT: GlobalErrorPalette = { bg: "#f2f7f0", surface: "#e4f0e1", ink: "#2e3a31", sub: "#5f7363", accent: "#3d8c5c", accentInk: "#ffffff" };
const DARK: GlobalErrorPalette = { bg: "#162019", surface: "#27362b", ink: "#e5f1e6", sub: "#a2b8a7", accent: "#7cc69a", accentInk: "#0e2415" };

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <GlobalErrorView
      error={error}
      retry={retry}
      appName={APP_NAME}
      app={CLIENT_ERROR_APP}
      appVersion={releases[0]?.version}
      light={LIGHT}
      dark={DARK}
      size="base"
      message="アプリの読み込み中に問題が起きました。「やり直す」を押すと、元に戻ることがあります。"
    />
  );
}
