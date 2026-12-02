import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@note/core/components/ServiceWorkerRegister";
import "./globals.css";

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

// 写真を拡大して見ることがあるので、ピンチ拡大は止めない(さくひんノート・おやノートと同じ)。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f0f7fc",
};

// 土台の段階。ログイン(@note/core/auth)と下のタブは、画面を作るときに足す(docs/SPEC.md §13)。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <div className="flex-1 pb-12">{children}</div>
      </body>
    </html>
  );
}
