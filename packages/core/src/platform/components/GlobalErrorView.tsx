"use client";

import { useEffect } from "react";
import { reportClientError, type ClientErrorApp } from "../clientErrors";

/** global-error の配色。globals.css は読み込まれないので、アプリの値を最小限だけ複製して渡す。 */
export type GlobalErrorPalette = {
  bg: string;
  surface: string;
  ink: string;
  sub: string;
  accent: string;
  accentInk: string;
};

const SIZE = {
  sm: { title: "1.125rem", text: "0.875rem", buttonPadding: "12px" },
  base: { title: "1.25rem", text: "1rem", buttonPadding: "14px" },
} as const;

const DEFAULT_MESSAGE = "アプリの読み込み中に問題が起きました。記録はこの端末に保存されているので、やり直しても消えません。";

function paletteCss(p: GlobalErrorPalette, scheme: "light" | "dark"): string {
  return `--ge-bg: ${p.bg}; --ge-surface: ${p.surface}; --ge-ink: ${p.ink}; --ge-sub: ${p.sub}; --ge-accent: ${p.accent}; --ge-accent-ink: ${p.accentInk}; color-scheme: ${scheme};`;
}

/**
 * ルートレイアウト自身でエラーが起きたときの最後の砦(アプリの app/global-error.tsx から返す。#366・#485)。
 * error.tsx は同じセグメントの layout.tsx を包まないため、そこで throw された場合はこちらが使われる
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md)。
 *
 * ルートレイアウトを置き換えるため、次の制約がある:
 *  - <html> / <body> を自分で持つ
 *  - globals.css(Tailwind も)が読み込まれない。そのため style 属性で書き、配色はアプリから受け取る
 *  - metadata / generateMetadata は使えないので、タイトルは React の <title> で指定する
 *
 * prop は `retry` であって `reset` ではない(Next 16)。
 */
export function GlobalErrorView({
  error,
  retry,
  appName,
  app,
  appVersion,
  light,
  dark,
  message = DEFAULT_MESSAGE,
  size = "sm",
}: {
  error: Error & { digest?: string };
  retry: () => void;
  /** タイトル(「エラーが発生しました | 〇〇ノート」)に出す、アプリの名前。 */
  appName: string;
  /** 渡すと、エラーを client_errors へも送る(source は error-boundary。ErrorView と同じ)。 */
  app?: ClientErrorApp;
  appVersion?: string;
  /** 明るい表示の配色。 */
  light: GlobalErrorPalette;
  /** 暗い表示(prefers-color-scheme: dark)の配色。ダークモードでも明るい表示のアプリは渡さない。 */
  dark?: GlobalErrorPalette;
  /** 説明の文言。既定は「記録はこの端末に保存されている」前提(端末内に保存するアプリ用)。オンラインで保存するアプリは差し替える。 */
  message?: string;
  /** 文字の大きさ。既定は sm(あさノート・よるノート)。 */
  size?: "sm" | "base";
}) {
  useEffect(() => {
    // 本番では Server Component 由来のエラーは digest だけが渡る。サーバー側のログと突き合わせられるよう、そのまま出す。
    console.error(error);
    if (app) reportClientError(app, "error-boundary", error, appVersion);
  }, [error, app, appVersion]);

  const s = SIZE[size];
  const css = `:root { ${paletteCss(light, "light")} }` + (dark ? ` @media (prefers-color-scheme: dark) { :root { ${paletteCss(dark, "dark")} } }` : "");

  return (
    <html lang="ja">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily: "system-ui, sans-serif",
          background: "var(--ge-bg)",
          color: "var(--ge-ink)",
        }}
      >
        <title>{`エラーが発生しました | ${appName}`}</title>
        <style>{css}</style>
        <main style={{ width: "100%", maxWidth: "28rem", textAlign: "center" }}>
          <h1 style={{ fontSize: s.title, fontWeight: 700 }}>エラーが発生しました</h1>
          <p
            style={{
              marginTop: "16px",
              borderRadius: "16px",
              background: "var(--ge-surface)",
              padding: "24px 16px",
              fontSize: s.text,
              lineHeight: 1.7,
              color: "var(--ge-sub)",
            }}
          >
            {message}
          </p>
          {error.digest && <p style={{ marginTop: "12px", fontSize: "0.75rem", color: "var(--ge-sub)" }}>エラーID: {error.digest}</p>}
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: "16px",
              width: "100%",
              borderRadius: "9999px",
              border: "none",
              background: "var(--ge-accent)",
              color: "var(--ge-accent-ink)",
              padding: s.buttonPadding,
              fontSize: s.text,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            やり直す
          </button>
        </main>
      </body>
    </html>
  );
}
