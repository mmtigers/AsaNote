import { expect, test } from "@playwright/test";

// 長い題名が、一覧の☆(お気に入り)に重ならないこと。実際の配置は単体テスト(jsdom)では分からないので、ここで測る。
// ログイン後の画面なので、CI のビルドの接続先(placeholder)への通信を横取りして、作品を返す。
const USER_ID = "11111111-1111-4111-8111-111111111111";
const CHILD_ID = "22222222-2222-4222-8222-222222222222";

const TITLES = ["運動会", "神戸どうぶつ王国の思い出", "あ".repeat(50), "A".repeat(50), "最後の段に1点だけ残る作品のとても長い題名です。五十文字まで入れられます"];

const tables: Record<string, unknown[]> = {
  children: [{ id: CHILD_ID, name: "はな", nickname: null, avatar_path: null, birth_date: "2020-05-01", created_by: USER_ID, created_at: "2026-01-01T00:00:00Z" }],
  sakuhin_works: TITLES.map((title, i) => ({
    id: `33333333-3333-4333-8333-00000000000${i}`,
    child_id: CHILD_ID,
    created_by: USER_ID,
    made_on: "2026-12-24",
    title,
    kind: "drawing",
    memo: "",
    frame: "gold",
    is_featured: false,
    image_path: `u/${i}.jpg`,
    thumb_path: `u/${i}_thumb.jpg`,
    width: 800,
    height: 600,
    created_at: `2026-12-24T00:00:0${9 - i}Z`,
    deleted_at: null,
  })),
};

test("一覧の長い題名は「…」で省略し、☆に重ならない", async ({ page }) => {
  const session = {
    access_token: "e2e-access-token",
    refresh_token: "e2e-refresh-token",
    token_type: "bearer",
    expires_in: 3600 * 24 * 365,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 365,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "mom@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
  await page.addInitScript((value) => window.localStorage.setItem("sb-placeholder-auth-token", value), JSON.stringify(session));
  await page.route("https://placeholder.supabase.co/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.startsWith("/auth/v1/") ? {} : (tables[path.replace("/rest/v1/", "")] ?? []);
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  for (const width of [320, 412]) {
    await page.setViewportSize({ width, height: 915 });
    await page.goto("/");
    for (const title of TITLES) {
      const star = page.getByRole("button", { name: `『${title}』をお気に入り` });
      await expect(star).toBeVisible();
      const titleBox = (await page.locator(".museum-caption-title", { hasText: title }).boundingBox())!;
      const starBox = (await star.boundingBox())!;
      expect(titleBox.x + titleBox.width, `${width}px: ${title}`).toBeLessThanOrEqual(starBox.x);
    }
  }
});
