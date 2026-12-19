"use client"; // エラーバウンダリはClient Componentである必要がある

import { GlobalErrorView, type GlobalErrorPalette } from "@note/core/platform/components/GlobalErrorView";
import { releases } from "@/data/releases";
import { APP_NAME, CLIENT_ERROR_APP } from "@/lib/appConfig";

// ルートレイアウト自身でエラーが起きたときの最後の砦。画面と報告(client_errors)は core の GlobalErrorView(#366・#485)。
// globals.css が読み込まれないので、配色はここに持つ(globals.css と同じ値を最小限だけ複製している。色を変えるときは両方直すこと)。
// prop は `retry` であって `reset` ではない(Next 16)。
const LIGHT: GlobalErrorPalette = { bg: "#f4f3fb", surface: "#ebe9f8", ink: "#2f2f4a", sub: "#7d7b9c", accent: "#4b4fb0", accentInk: "#ffffff" };
const DARK: GlobalErrorPalette = { bg: "#14152a", surface: "#272a4d", ink: "#eceaff", sub: "#a9a7cf", accent: "#9a9df0", accentInk: "#14152a" };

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
    />
  );
}
