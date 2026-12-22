import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { ServiceWorkerRegister } from "@note/core/platform/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { OfflineNotice } from "@note/core/platform/components/OfflineNotice";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { AppBottomNav } from "@/components/AppBottomNav";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { Overlays } from "@/components/Overlays";
import { UiProvider } from "@/lib/UiProvider";
import { EigaProvider } from "@/lib/EigaProvider";
import { LegalLinks } from "@note/core/platform/components/LegalLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "えいがノート 〜観たい映画と、観た映画〜",
  description: "観たい映画をためて、観たら記録に残すノート。",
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
    title: "えいがノート",
  },
};

// スクショの文字を拡大して読むことがあるので、ピンチ拡大は止めない(さくひんノート・おやノートと同じ)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#9e1f37" },
    { media: "(prefers-color-scheme: dark)", color: "#5c1422" },
  ],
};

// ログインはほかのノートと同じ Supabase(@note/core/platform/auth)。下のタブは core の BottomNav(docs/SPEC.md §5)。
// 想定外のエラーと、画面で受け止めたエラーは client_errors へ送る(送り先は appConfig.ts の CLIENT_ERROR_APP。#485)。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="eiga" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <AuthProvider>
          <ToastProvider>
            <EigaProvider>
              <UiProvider>
                <div className="flex-1 pb-28">
                  <OfflineNotice />
                  {children}
                  <LegalLinks />
                </div>
                <Overlays />
                <AppBottomNav />
              </UiProvider>
            </EigaProvider>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
