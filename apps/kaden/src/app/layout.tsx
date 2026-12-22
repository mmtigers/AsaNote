import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { ServiceWorkerRegister } from "@note/core/platform/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { OfflineNotice } from "@note/core/platform/components/OfflineNotice";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { Shell } from "@/components/Shell";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { LegalLinks } from "@note/core/platform/components/LegalLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "かでんノート 〜うちの家電の毎日〜",
  description: "うちの家電が今月どれくらい働いてくれたかを眺めて、ねぎらうノート。",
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
    statusBarStyle: "default",
    title: "かでんノート",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffaeb" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1a12" },
  ],
};

// ログインはほかのノートと同じ Supabase(@note/core/platform/auth)。家はサーバーに保存する(docs/SPEC.md §9.3)。
// 想定外のエラーと、画面で受け止めたエラーは client_errors へ送る(送り先は appConfig.ts の CLIENT_ERROR_APP。#485)。
// 下のタブ(@note/core の BottomNav)がはみ出す分は、本文の下の余白(pb-28)で空ける。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="kaden" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <div className="flex-1 pb-28">
          <AuthProvider>
            <ToastProvider>
              <OfflineNotice />
              <Shell>{children}</Shell>
              <LegalLinks />
            </ToastProvider>
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}
