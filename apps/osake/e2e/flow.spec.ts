import { expect, test, type Page } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// ログイン後の主な流れ(きろくする → これまで → お酒の画面)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限は supabase/tests/rls.test.sql で確かめる。

function osake() {
  return new FakeSupabase({
    defaults: {
      osake_drinks: { wine_color: null, origin_country: null, origin_pref: null, origin_region: null, shared: false },
      osake_tastings: { memo: null, photo_path: null },
    },
    children: { osake_drinks: [{ table: "osake_tastings", key: "drink_id" }] },
  });
}

/** 「これまで」から「きろくする」を開く(保存すると、開いた画面へ戻る)。 */
async function openRecord(page: Page) {
  await page.goto("/log");
  await expect(page.getByRole("heading", { name: "飲んだお酒" })).toBeVisible();
  await page.getByRole("navigation", { name: "メインメニュー" }).getByRole("link", { name: /きろくする/ }).click();
  await expect(page.getByLabel(/お酒の名前/)).toBeVisible();
}

/** 必須の3つ(どうだった?・飲みごたえ・味)を選んで保存する。 */
async function rateAndSave(page: Page) {
  await page.getByRole("radiogroup", { name: "どうだった?" }).getByRole("radio", { name: "また飲みたい" }).click();
  await page.getByRole("radiogroup", { name: "飲みごたえは?" }).getByRole("radio", { name: "ふつう", exact: true }).click();
  await page.getByRole("radiogroup", { name: "甘口? 辛口?" }).getByRole("radio", { name: "辛口", exact: true }).click();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("記録しました")).toBeVisible();
}

test("新しいお酒を記録すると、これまでに出て、お酒の画面で記録が見られる", async ({ page }) => {
  const fake = osake();
  await fake.install(page);
  await openRecord(page);

  await page.getByLabel(/お酒の名前/).fill("山の井 純米");
  await rateAndSave(page);

  await expect(page).toHaveURL(/\/log$/);
  await expect.poll(() => fake.rows("osake_drinks").map((d) => [d.name, d.kind])).toEqual([["山の井 純米", "sake"]]);
  expect(fake.rows("osake_tastings").map((t) => [t.rating, t.body, t.axis])).toEqual([[1, 3, 5]]);

  const row = page.getByRole("link", { name: /山の井 純米/ });
  await expect(row).toBeVisible();
  await page.reload();
  await row.click();
  await expect(page.getByRole("heading", { name: "山の井 純米" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "記録(1件)" })).toBeVisible();
});

test("登録済みのお酒は名前の候補から選ぶと、お酒を増やさずに記録だけ足す", async ({ page }) => {
  const fake = osake();
  const drinkId = fake.newId();
  fake.rows("osake_drinks").push({
    id: drinkId,
    created_by: USER_ID,
    kind: "sake",
    name: "山の井 純米",
    wine_color: null,
    origin_country: null,
    origin_pref: null,
    origin_region: null,
    shared: false,
    created_at: "2026-12-01T00:00:00Z",
  });
  fake.rows("osake_tastings").push({
    id: fake.newId(),
    drink_id: drinkId,
    created_by: USER_ID,
    tasted_on: "2026-12-01",
    rating: 2,
    body: 3,
    axis: 3,
    cups: 1,
    scene: "home",
    memo: null,
    photo_path: null,
    created_at: "2026-12-01T00:00:00Z",
  });
  await fake.install(page);
  await openRecord(page);

  await page.getByLabel(/お酒の名前/).fill("山の井");
  await page.getByRole("list", { name: "登録済みのお酒" }).getByRole("button", { name: /山の井 純米/ }).click();
  await expect(page.getByText("・記録を足します")).toBeVisible();
  await rateAndSave(page);

  await expect.poll(() => fake.rows("osake_tastings").length).toBe(2);
  expect(fake.rows("osake_drinks")).toHaveLength(1);
  expect(fake.rows("osake_tastings").every((t) => t.drink_id === drinkId)).toBe(true);

  await page.getByRole("link", { name: /山の井 純米/ }).click();
  await expect(page.getByRole("heading", { name: "記録(2件)" })).toBeVisible();
});
