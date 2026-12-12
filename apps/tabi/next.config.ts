import type { NextConfig } from "next";
import { buildSecurityHeaders } from "@note/core/platform/csp";

// あさノート・よるノート・おやノート・さくひんノートと同じセキュリティヘッダ。CSP は静的なまま使える方式(nonce なし)で、
// 理由と許可の内容は packages/core/src/platform/csp.ts(全アプリで共用)を参照。
const securityHeaders = buildSecurityHeaders({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
