import { defineConfig, devices } from "@playwright/test";

// このアプリはSupabase未接続でも(ログインしなくても)端末内で完結して動くため、
// E2E(ログイン不要な範囲)ではダミー値で十分。実際のSupabaseには接続しない。
// グループ作成・招待コード参加などログインが前提のE2Eは別Issueで検討する。
//
// 本番ビルド(next start)に対して動かす(#361。ほかのアプリと同じ)。dev サーバーだと CSP が本番と違い
// (dev だけ 'unsafe-eval' を許可する。packages/core/src/platform/csp.ts)、本番だけで起きる違反を見逃すため。
// 先にビルドしておく。NEXT_PUBLIC_* と CSP はビルド時に埋め込まれるので、ダミー値はビルドに渡す:
//   NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder-anon-key npm run build
const PORT = 3000;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "html",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    // ローカルでは事前インストール済みの Chromium を使う(CI では playwright install で入れる)。
    // ほかのアプリの playwright.config.ts と同じ指定(#499 の手元実行で、asa だけ起動できなかった)。
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
      args: ["--no-sandbox"],
    },
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
