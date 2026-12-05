import type { NextConfig } from "next";
import { buildSecurityHeaders } from "@note/core/platform/csp";

// あさノート・よるノート・おやノートと同じセキュリティヘッダ。CSP は静的なまま使える方式(nonce なし)で、
// 理由と許可の内容は packages/core/src/platform/csp.ts(全アプリで共用)を参照。
const securityHeaders = buildSecurityHeaders({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  // 常設展のタブは美術館の「お気に入り」に統合した。古い /featured のリンクは美術館へ送る(SPEC §5.7)。
  async redirects() {
    return [
      { source: "/featured", destination: "/", permanent: false },
      // 「共有」は「設定」に変えた(設定 › 家族・お子さま・アカウント)。
      { source: "/group", destination: "/settings", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
