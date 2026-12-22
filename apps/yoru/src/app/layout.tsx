import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { BottomNav } from "@/components/BottomNav";
import { LocalDbNotice } from "@/components/LocalDbNotice";
import { SyncFailureNotice } from "@/components/SyncFailureNotice";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { LegalLinks } from "@note/core/platform/components/LegalLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "よるノート",
  description: "帰宅から就寝までの夜のようすを、寝る前にサッと記録する家族向けメモアプリ。",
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
    title: "よるノート",
  },
};

// ピンチ拡大は許可する(#521。あさノートと同じ判断)。以前は PWA の操作感のために禁止していたが、
// 補足の文字のコントラスト(#520)と文字の大きさ(12px 以上)をそろえたうえで、userScalable と maximumScale をセットで外した。
// 入力欄をタップしたときの自動の拡大は、入力欄の文字を 16px 以上にして防ぐ(globals.css)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f3fb" },
    { media: "(prefers-color-scheme: dark)", color: "#14152a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="yoru" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <AuthProvider>
          <ToastProvider>
            <div className="flex-1 pb-28">
              {children}
              <LegalLinks />
            </div>
            <LocalDbNotice />
            <SyncFailureNotice />
            <BottomNav />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
