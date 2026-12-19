"use client"; // エラーバウンダリはClient Componentである必要がある

import { GlobalErrorView, type GlobalErrorPalette } from "@note/core/platform/components/GlobalErrorView";
import { releases } from "@/data/releases";
import { APP_NAME, CLIENT_ERROR_APP } from "@/lib/appConfig";

// ルートレイアウト自身でエラーが起きたときの最後の砦。画面と報告(client_errors)は core の GlobalErrorView(#366・#485)。
// globals.css が読み込まれないので、配色はここに持つ(globals.css と同じ値を最小限だけ複製している。色を変えるときは両方直すこと)。
// prop は `retry` であって `reset` ではない(Next 16)。
const LIGHT: GlobalErrorPalette = { bg: "#fff5f6", surface: "#fdecef", ink: "#4a3640", sub: "#9c7f89", accent: "#e0668a", accentInk: "#ffffff" };
const DARK: GlobalErrorPalette = { bg: "#241821", surface: "#3a2530", ink: "#f6e7eb", sub: "#cba7b2", accent: "#f18ba9", accentInk: "#2b121a" };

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
