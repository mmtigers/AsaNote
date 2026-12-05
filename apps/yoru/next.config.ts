import type { NextConfig } from "next";
import { buildSecurityHeaders } from "@note/core/platform/csp";

// Issue #62: 認証 Cookie を扱うアプリとして最低限のセキュリティヘッダを付与する。
// CSP は静的なまま使える方式(nonce なし)にしている。理由と許可の内容は packages/core/src/platform/csp.ts(あさノートと共用)を参照。
const securityHeaders = buildSecurityHeaders({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // 「共有」(/group)は「設定」(/settings)に作り直した。古いリンク・ブックマーク・ホーム画面に置いたショートカットのために、
  // 同じ中身(グループ)の画面へ移す。ブラウザに覚えさせない一時的な転送(307)にしておく。
  async redirects() {
    return [{ source: "/group", destination: "/settings/family", permanent: false }];
  },
};

export default nextConfig;
