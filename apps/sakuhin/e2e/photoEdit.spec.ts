import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// 収蔵した作品の写真を直せること(四隅・向き → 仕上がりの確認 → 保存)。本物の canvas と CSP を通す。通信は横取りする。
const USER_ID = "11111111-1111-4111-8111-111111111111";
const CHILD_ID = "22222222-2222-4222-8222-222222222222";
const WORK_ID = "33333333-3333-4333-8333-333333333333";

test("収蔵した作品の写真を、向きを変えて保存できる", async ({ page }) => {
  const session = {
    access_token: "e2e-access-token",
    refresh_token: "e2e-refresh-token",
    token_type: "bearer",
    expires_in: 3600 * 24 * 365,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 365,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "mom@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
  const work = {
    id: WORK_ID, child_id: CHILD_ID, created_by: USER_ID, made_on: "2026-12-24", title: "にじ", kind: "drawing", memo: "", frame: "gold", is_featured: false,
    image_path: `${USER_ID}/${WORK_ID}.jpg`, thumb_path: `${USER_ID}/${WORK_ID}_thumb.jpg`, width: 512, height: 512, created_at: "2026-12-24T00:00:00Z", deleted_at: null as string | null,
  };
  const child = { id: CHILD_ID, name: "はな", nickname: null, avatar_path: null, birth_date: "2020-05-01", created_by: USER_ID, created_at: "2026-01-01T00:00:00Z" };
  const png = readFileSync("public/icons/icon-512.png");
  const patches: Record<string, unknown>[] = [];
  await page.addInitScript((value) => window.localStorage.setItem("sb-placeholder-auth-token", value), JSON.stringify(session));
  await page.route("https://placeholder.supabase.co/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "/auth/v1/user") return json(session.user);
    if (path === "/rest/v1/children") return json([child]);
    if (path === "/rest/v1/sakuhin_works") {
      if (request.method() !== "PATCH") return json([work]);
      patches.push(request.postDataJSON() as Record<string, unknown>);
      Object.assign(work, patches[0]);
      return json([{ id: WORK_ID }]);
    }
    if (path === "/storage/v1/object/sign/sakuhin-works") {
      const { paths } = request.postDataJSON() as { paths: string[] };
      return json(paths.map((p) => ({ path: p, error: null, signedURL: `/object/sign/sakuhin-works/${p}?token=x` })));
    }
    if (path.startsWith("/storage/v1/object/sign/")) return route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png });
    return json(path.startsWith("/rest/v1/") ? [] : {});
  });

  await page.goto(`/work?id=${WORK_ID}`);
  await page.getByRole("button", { name: /写真を直す/ }).click();
  await expect(page.getByRole("img", { name: "作品の写真" })).toBeVisible();
  // 点が写真の角にあっても、画面が横にはみ出さない。
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // 「別の写真を選ぶ」が、下に固定した「この形で直す」に隠れない。
  const other = (await page.getByRole("button", { name: /別の写真を選ぶ/ }).boundingBox())!;
  const main = (await page.getByRole("button", { name: "この形で直す" }).boundingBox())!;
  expect(other.y + other.height).toBeLessThanOrEqual(main.y);

  await page.getByRole("button", { name: "↻ 90°回す" }).click();
  // 上の角を下げて、縦を短くする。
  for (const corner of ["左上", "右上"]) {
    await page.getByRole("button", { name: new RegExp(`^${corner}の角`) }).focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
  }
  await page.getByRole("button", { name: "この形で直す" }).click();
  await expect(page.getByRole("img", { name: "直したあとの写真" })).toBeVisible();

  await page.getByRole("button", { name: "この写真で保存する" }).click();

  await expect(page.getByRole("heading", { name: "『にじ』" })).toBeVisible();

  expect(patches).toHaveLength(1);
  expect(patches[0]!.image_path).toMatch(new RegExp(`^${USER_ID}/${WORK_ID}-[0-9a-f]{8}[.]jpg$`));
  expect(patches[0]!.width).toBe(512);
  expect(patches[0]!.height as number).toBeLessThan(512);
});
