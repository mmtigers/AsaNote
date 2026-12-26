import type { NextConfig } from "next";
import { buildSecurityHeaders } from "@note/core/platform/csp";

// あさノート・よるノート・おやノート・さくひんノートと同じセキュリティヘッダ。CSP は静的なまま使える方式(nonce なし)で、
// 理由と許可の内容は packages/core/src/platform/csp.ts(全アプリで共用)を参照。
const securityHeaders = buildSecurityHeaders({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev: process.env.NODE_ENV === "development",
  // 記録の画面の「現在地から探す」で使う(docs/SPEC.md §9.3)。
  geolocation: true,
});

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
