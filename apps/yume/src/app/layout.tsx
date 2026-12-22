import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { ServiceWorkerRegister } from "@note/core/platform/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { AppBottomNav } from "@/components/AppBottomNav";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { LegalLinks } from "@note/core/platform/components/LegalLinks";
import "./globals.css";

// 一度も開いたことのない詳細(/item?id=…)も、圏外で開けるように、画面の殻を先に控えさせる(#425)。
const PRECACHE_PAGES = ["/item"] as const;

export const metadata: Metadata = {
  title: "ゆめノート 〜いつかやりたいこと〜",
  description: "家族で「いつかやりたいこと」をメモして、時期が来たら思い出せる、ゆめのノート。",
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
    title: "ゆめノート",
  },
};

// 写真を拡大して見ることがあるので、ピンチ拡大は止めない(かざるノート・おやノートと同じ)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f7fc" },
    { media: "(prefers-color-scheme: dark)", color: "#13202b" },
  ],
};

// ログインはほかのノートと同じ Supabase(@note/core/platform/auth)。下のタブは core の BottomNav(SPEC §6.2)。
// 想定外のエラーと、画面で受け止めたエラーは client_errors へ送る(送り先は appConfig.ts の CLIENT_ERROR_APP。#485)。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister precachePages={PRECACHE_PAGES} />
        <InstallBridge appId="yume" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <AuthProvider>
          <ToastProvider>
            <div className="flex-1 pb-28">
              {children}
              <LegalLinks />
            </div>
            <AppBottomNav />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
