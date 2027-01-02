import { expect, test } from "@playwright/test";
import { FakeSupabase } from "./fakeSupabase";

// ログイン後の主な流れ(ゆめを足す → ゆめの画面 → 叶った)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限は supabase/tests/rls.test.sql で確かめる。

function yume() {
  return new FakeSupabase({
    defaults: { yume_items: { memo: "", balloon_color: null, emoji: null, fulfilled_on: null, fulfilled_note: null } },
    children: {
      yume_items: [
        { table: "yume_item_photos", key: "item_id" },
        { table: "yume_item_links", key: "item_id" },
        { table: "yume_comments", key: "item_id" },
      ],
    },
  });
}

test("ゆめを足すと一覧に出て、再読み込みしても残る", async ({ page }) => {
  const fake = yume();
  await fake.install(page);
  await page.goto("/add");
  await page.getByLabel(/やりたいこと/).fill("家族で海に行く");
  await page.getByRole("button", { name: "🎈 空へ放つ" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: /家族で海に行く/ }).first()).toBeVisible();
  await expect.poll(() => fake.rows("yume_items").map((d) => d.title)).toEqual(["家族で海に行く"]);

  await page.reload();
  await expect(page.getByRole("link", { name: /家族で海に行く/ }).first()).toBeVisible();
});

test("ゆめの画面から「叶った!」で叶った日を保存すると、お祝いが出て、叶ったゆめになる", async ({ page }) => {
  const fake = yume();
  await fake.install(page);
  await page.goto("/add");
  await page.getByLabel(/やりたいこと/).fill("富士山に登る");
  await page.getByRole("button", { name: "🎈 空へ放つ" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: /富士山に登る/ }).first().click();
  await expect(page.getByRole("heading", { name: "富士山に登る" })).toBeVisible();
  await page.getByRole("link", { name: "🎉 叶った!" }).click();

  await expect(page.getByLabel("叶った日")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await page.getByLabel(/ひとこと感想/).fill("朝日がきれいだった");
  await page.getByRole("button", { name: "叶ったことにする" }).click();

  await expect(page.getByRole("status", { name: /富士山に登る、叶った!叶った星 1こ目/ })).toBeVisible();
  await expect.poll(() => fake.rows("yume_items")[0]?.fulfilled_note).toBe("朝日がきれいだった");
  expect(fake.rows("yume_items")[0]?.fulfilled_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
