import type { Metadata, Viewport } from "next";
import { ClientErrorReporter } from "@note/core/platform/components/ClientErrorReporter";
import { releases } from "@/data/releases";
import { CLIENT_ERROR_APP } from "@/lib/appConfig";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { InstallBridge } from "@note/core/platform/components/InstallBridge";
import { BottomNav } from "@/components/BottomNav";
import { LocalDbNotice } from "@/components/LocalDbNotice";
import { SyncFailureNotice } from "@/components/SyncFailureNotice";
import { AuthProvider } from "@/lib/auth/AuthProvider";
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

// ホーム画面から起動したPWAとして片手で使う前提で、ピンチ拡大は禁止する(あさノートと同じ判断)。
// 見直すときは userScalable と maximumScale をセットで外すこと。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f4f3fb",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="yoru" />
        <ClientErrorReporter app={CLIENT_ERROR_APP} appVersion={releases[0]?.version} />
        <AuthProvider>
          <div className="flex-1 pb-28">{children}</div>
          <LocalDbNotice />
          <SyncFailureNotice />
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
