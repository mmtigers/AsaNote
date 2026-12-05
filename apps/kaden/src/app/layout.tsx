import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@note/core/platform/components/ServiceWorkerRegister";
import { Shell } from "@/components/Shell";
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
  themeColor: "#fffaeb",
};

// ログインは無い(最初は端末の中だけに保存する。docs/SPEC.md §9.3)。
// 下のタブ(@note/core の BottomNav)がはみ出す分は、本文の下の余白(pb-28)で空ける。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--ink)]">
        <ServiceWorkerRegister />
        <div className="flex-1 pb-28">
          <Shell>{children}</Shell>
        </div>
      </body>
    </html>
  );
}
