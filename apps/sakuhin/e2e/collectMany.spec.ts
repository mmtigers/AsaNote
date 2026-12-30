import { expect, test } from "@playwright/test";

// 写真をまとめて選んで順番に収蔵できること、入力途中で画面を開き直しても四隅を合わせ直せること。
// 本物の canvas・IndexedDB を使う動きなので、単体テスト(jsdom)では分からない。通信は横取りする。
const USER_ID = "11111111-1111-4111-8111-111111111111";
const CHILD_ID = "22222222-2222-4222-8222-222222222222";
const PHOTOS = ["public/apple-touch-icon.png", "public/icons/icon-512.png"];

test("2枚まとめて選び、途中で開き直して補正し直し、順番に収蔵する", async ({ page }) => {
  const session = {
    access_token: "e2e-access-token",
    refresh_token: "e2e-refresh-token",
    token_type: "bearer",
    expires_in: 3600 * 24 * 365,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 365,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "mom@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
  const child = { id: CHILD_ID, name: "はな", nickname: null, avatar_path: null, birth_date: "2020-05-01", created_by: USER_ID, created_at: "2026-01-01T00:00:00Z" };
  const saved: string[] = [];
  await page.addInitScript((value) => window.localStorage.setItem("sb-placeholder-auth-token", value), JSON.stringify(session));
  await page.route("https://placeholder.supabase.co/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/rest/v1/sakuhin_works" && request.method() === "POST") {
      saved.push((request.postDataJSON() as { id: string }).id);
      return route.fulfill({ status: 201, body: "" });
    }
    const body = path === "/auth/v1/user" ? session.user : path === "/rest/v1/children" ? [child] : path.startsWith("/rest/v1/") ? [] : {};
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.goto("/collect");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /写真から選ぶ/ }).click();
  expect((await chooser).isMultiple()).toBe(true);
  await (await chooser).setFiles(PHOTOS);

  await expect(page.getByText("選んだ写真 1 / 2枚目")).toBeVisible();
  await page.getByRole("button", { name: "この形で直す" }).click();
  await page.getByPlaceholder("例: ママとうさぎ").fill("にじ");
  await page.getByRole("button", { name: "収蔵する", exact: true }).click();
  await page.getByRole("button", { name: "次の写真へ(残り1枚)" }).click();

  await expect(page.getByText("選んだ写真 2 / 2枚目")).toBeVisible();
  await page.getByRole("button", { name: "この形で直す" }).click();
  await page.getByPlaceholder("例: ママとうさぎ").fill("うみ");
  // 入力途中の内容が端末に残るまで待つ(少し待ってから保存する作り)。
  await page.waitForTimeout(1500);

  await page.reload();
  await page.getByRole("button", { name: "続きから収蔵する" }).click();
  await page.getByRole("button", { name: "← もどる" }).click();
  await expect(page.getByRole("img", { name: "作品の写真" })).toBeVisible();
  await page.getByRole("button", { name: "この形で直す" }).click();
  await expect(page.getByPlaceholder("例: ママとうさぎ")).toHaveValue("うみ");
  await page.getByRole("button", { name: "収蔵する", exact: true }).click();
  await expect(page.getByRole("heading", { name: "収蔵しました" })).toBeVisible();
  expect(new Set(saved).size).toBe(2);
});
