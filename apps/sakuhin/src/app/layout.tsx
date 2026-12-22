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

export const metadata: Metadata = {
  title: "かざるノート 〜我が家の美術館〜",
  description: "子どもが持ち帰った作品を写真で残して、額縁に入れて見返せる、我が家の美術館。",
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
    title: "かざるノート",
  },
};

// あさノート・よるノートと違って、ピンチ拡大を禁止しない。作品の細部を拡大して見るアプリなので
// (docs/SPEC.md §5.5)、ブラウザの拡大を止めない(おやノートと同じ)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ステータスバーの色。端末の明暗の設定に合わせる(#539)。暗いほうは globals.css の暗い表示の色。
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f6f0" },
    { media: "(prefers-color-scheme: dark)", color: "#162019" },
  ],
};

// ログインはあさノート・よるノートと同じ Supabase(@note/core/platform/auth)。下のタブは core の BottomNav(SPEC §6.3)。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <InstallBridge appId="sakuhin" />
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
