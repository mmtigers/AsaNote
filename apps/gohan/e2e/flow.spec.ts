import { expect, test } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// ログイン後の主な流れ(図鑑 → レシピ → 記録)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限と、定番を戻すトリガーは supabase/tests/rls.test.sql で確かめる。

function cookbook() {
  return new FakeSupabase({
    // 列の既定値(supabase/schema.sql)
    defaults: {
      gohan_recipes: { builtin_key: null, category: "main", body: "", url: null, source: "", best_version: 1, next_note: "", hidden: false },
      gohan_versions: { base: null, change: "", edits: [] },
      gohan_logs: { ratings: {}, reactions: {}, photo_path: null },
    },
    children: {
      gohan_recipes: [
        { table: "gohan_versions", key: "recipe_id" },
        { table: "gohan_shots", key: "recipe_id" },
        { table: "gohan_logs", key: "recipe_id" },
      ],
    },
  });
}

test("はじめの料理を「また作る」で記録すると、図鑑に回数が出て、再読み込みしても残る", async ({ page }) => {
  const fake = cookbook();
  await fake.install(page);
  await page.goto("/");
  await page.getByRole("link", { name: /肉じゃが/ }).click();
  await expect(page.getByRole("heading", { name: "肉じゃが" })).toBeVisible();

  await page.getByRole("link", { name: "料理せずに記録する" }).click();
  await expect(page.getByRole("heading", { name: "肉じゃがを記録" })).toBeVisible();
  const again = page.getByRole("button", { name: "あなた また作る" });
  await again.click();
  await expect(again).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "記録する", exact: true }).click();

  // レシピの画面へ戻り、知らせが出る。サーバーにはレシピの行・版1・記録が入る。
  await expect(page.getByText("記録しました", { exact: true })).toBeVisible();
  await expect.poll(() => fake.rows("gohan_recipes").map((r) => r.builtin_key)).toEqual(["nikujaga"]);
  expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1]);
  expect(fake.rows("gohan_logs").map((l) => l.ratings)).toEqual([{ [USER_ID]: "again" }]);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /肉じゃが/ })).toContainText("1回");
  await page.reload();
  await expect(page.getByRole("link", { name: /肉じゃが/ })).toContainText("1回");
});

test("変えた点を書いて「また作る」を付けると、新しい版ができて定番になる", async ({ page }) => {
  const fake = cookbook();
  await fake.install(page);
  await page.goto("/");
  await page.getByRole("link", { name: /卵焼き/ }).click();
  await page.getByRole("link", { name: "料理せずに記録する" }).click();
  await expect(page.getByRole("heading", { name: "卵焼きを記録" })).toBeVisible();

  await page.getByRole("textbox", { name: "材料", exact: true }).fill("砂糖");
  await page.getByRole("textbox", { name: "どう変えた", exact: true }).fill("大さじ1.5");
  await page.getByRole("button", { name: "あなた また作る" }).click();
  await page.getByRole("textbox", { name: "次への一言" }).fill("だしを足す");
  await page.getByRole("button", { name: "記録する", exact: true }).click();

  await expect(page.getByText("v2が定番になりました", { exact: true })).toBeVisible();
  await expect.poll(() => fake.rows("gohan_recipes")[0]?.best_version).toBe(2);
  expect(fake.rows("gohan_recipes")[0]?.next_note).toBe("だしを足す");
  expect(fake.rows("gohan_versions").map((v) => [v.n, v.base])).toEqual([
    [1, null],
    [2, 1],
  ]);
  expect(fake.rows("gohan_logs").map((l) => l.version)).toEqual([2]);
  await expect(page.getByText("つぎは、だしを足す")).toBeVisible();
});
