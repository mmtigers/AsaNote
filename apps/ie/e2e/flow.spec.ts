import { expect, test } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// ログイン後の主な流れ(#404)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限は supabase/tests/rls.test.sql で確かめる。

test("ログインして項目が無ければ、最初の5つを入れて、チェックできる", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto("/items");
  await expect(page.getByText("まだ「毎年のこと」がありません")).toBeVisible();

  await page.getByRole("button", { name: "この5つを入れる" }).click();
  await expect(page.getByRole("button", { name: /大掃除/ })).toBeVisible();
  await expect.poll(() => fake.rows("ie_items").length).toBe(5);
  await expect.poll(() => fake.rows("ie_checks").length).toBeGreaterThan(0);

  // 項目を開いて、チェックを1つ済みにする。サーバーにも残る。
  await page.getByRole("button", { name: /大掃除/ }).click();
  const firstCheck = page.getByRole("checkbox").first();
  await expect(firstCheck).toHaveAttribute("aria-checked", "false");
  await firstCheck.click();
  await expect(firstCheck).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => fake.rows("ie_checks").filter((c) => c.done_on).length).toBe(1);
  expect(fake.rows("ie_checks").find((c) => c.done_on)?.done_by).toBe(USER_ID);

  // 再読み込みしても、サーバーから同じ項目と済み印が出る。
  await page.reload();
  await page.getByRole("button", { name: /大掃除/ }).click();
  await expect(page.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
});

test("毎年のことを足して、チェックを全部そろえられる", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto("/items");
  await page.getByRole("button", { name: "＋ 毎年のことを足す" }).click();

  const sheet = page.getByRole("dialog", { name: "毎年のことを足す" });
  // 題名のラベルには見た目だけの「(必須)」が付く(#598)ので、読み上げの名前で探す。
  await sheet.getByRole("textbox", { name: "題名", exact: true }).fill("エアコンの掃除");
  await sheet.getByLabel(/チェック/).fill("フィルター\n室外機");
  await sheet.getByRole("button", { name: "足す", exact: true }).click();

  // 足した項目が開き、チェックが2つある。
  await expect(page.getByRole("checkbox", { name: "フィルター" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "室外機" })).toBeVisible();
  await expect.poll(() => fake.rows("ie_items").map((i) => i.title)).toEqual(["エアコンの掃除"]);

  await page.getByRole("checkbox", { name: "フィルター" }).click();
  await page.getByRole("checkbox", { name: "室外機" }).click();
  await expect(page.getByText("全部そろいました")).toBeVisible();
  await expect.poll(() => fake.rows("ie_checks").filter((c) => c.done_on).length).toBe(2);
});
