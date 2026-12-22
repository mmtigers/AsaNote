import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { BottomNav } from "@/components/BottomNav";
import { SyncFailureNotice } from "@/components/SyncFailureNotice";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { LegalLinks } from "@note/core/platform/components/LegalLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "あさノート",
  description: "登校前後のようすを、選ぶだけでサッと記録する家族向けメモアプリ。",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "あさノート",
  },
};

// ピンチ拡大は許可する(#521。2026-12-19 に判断を見直した)。以前は、PWA でネイティブアプリに近い操作感を保つため
// 禁止していた(#62、2026-09-18)。見直しの条件だった本文のコントラスト(補足の文字 --sub を 4.5:1 以上に。#520)と
// 文字の大きさ(11px 以下の文字を 12px 以上に)をそろえたうえで、userScalable と maximumScale をセットで外した
// (片方だけ外しても、iOS Safari は userScalable=false を無視することがあり、挙動が中途半端になる)。
// 入力欄をタップしたときの自動の拡大は、入力欄の文字を 16px 以上にして防ぐ(globals.css)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff5f6" },
    { media: "(prefers-color-scheme: dark)", color: "#241821" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="asa" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <AuthProvider>
          <ToastProvider>
            <div className="flex-1 pb-28">
              {children}
              <LegalLinks />
            </div>
            <SyncFailureNotice />
            <BottomNav />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
