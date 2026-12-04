import { expect, test } from "@playwright/test";

// 主な流れ(docs/SPEC.md §13 の 5)。見本の家から始めて、できごと・きろく・ありがとう・お手入れ・うちの家で始める・うらメニューまで。
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
});

test("見本の家: きょうの主役・できごと・はたらき一覧が出て、できごとを決められる", async ({ page }) => {
  await expect(page.getByText("いまは見本の家を表示しています。")).toBeVisible();
  await expect(page.getByRole("heading", { name: /きょうの主役/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /今月のはたらき/ })).toBeVisible();

  const ev = page.getByRole("region", { name: "できごと：また開けっぱなし" });
  await ev.getByRole("button", { name: "家族にも注意する" }).click();
  await expect(ev.getByText("家族にも注意するにしました")).toBeVisible();
});

test("家電の詳しい画面に社員証が出て、そこからきろくできる", async ({ page }) => {
  await page.getByRole("button", { name: /冷蔵庫/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "冷蔵庫さん" });
  await expect(dialog.getByText("株式会社 山田家")).toBeVisible();
  await expect(dialog.getByText("キッチン部 本部長")).toBeVisible();

  await dialog.getByRole("link", { name: /きょうのきろくをする/ }).click();
  await expect(page.getByRole("heading", { name: /冷蔵庫さんのきろく/ })).toBeVisible();
  await page.getByRole("button", { name: "作り置きが長持ち" }).click();
  await expect(page.getByRole("status")).toHaveText("冷蔵庫さん、てれています");
  await expect(page).toHaveURL(/\/$/);
});

test("「ちょっと困った」でできごとが起き、「がんばった」で時間が増える", async ({ page }) => {
  await page.getByRole("link", { name: "きろくする" }).click();
  await page.getByRole("button", { name: "電子レンジ", exact: true }).click();
  await page.getByRole("button", { name: "卵が爆発した" }).click();
  await expect(page.getByRole("region", { name: "できごと：卵ばくはつ" })).toBeVisible();

  await page.getByRole("link", { name: "きろくする" }).click();
  await page.getByRole("button", { name: "洗濯機", exact: true }).click();
  await page.getByRole("button", { name: /がんばった/ }).click();
  await expect(page.getByRole("status")).toHaveText("洗濯機さんのがんばりを残しました");
});

test("ありがとう・お手入れ", async ({ page }) => {
  await page.getByRole("link", { name: "ありがとう" }).click();
  await expect(page.getByText("家電のおかげで浮いた時間")).toBeVisible();
  await page.getByRole("button", { name: /みんなに「ありがとう」を伝える/ }).click();
  await expect(page.getByText("今月の「ありがとう」を伝えました。")).toBeVisible();

  await page.getByRole("link", { name: "お手入れ" }).click();
  await expect(page.getByRole("heading", { name: /お手入れリスト/ })).toBeVisible();
  const before = await page.getByRole("button", { name: "やった" }).count();
  await page.getByRole("button", { name: "やった" }).first().click();
  await expect(page.getByRole("button", { name: "やった" })).toHaveCount(before - 1);
});

test("うちの家で始めると見本が消え、家電をふやせる。うらメニューに組織図がある", async ({ page }) => {
  await page.getByRole("button", { name: "うちの家で始める" }).click();
  const start = page.getByRole("dialog", { name: "かでんノートをはじめる" });
  await start.getByLabel("苗字").fill("佐藤");
  await start.getByRole("button", { name: "はじめる" }).click();
  await expect(page.getByText("いまは見本の家を表示しています。")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /冷蔵庫/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "＋ 家電をふやす" }).click();
  const hireSheet = page.getByRole("dialog", { name: "家電をふやす" });
  await hireSheet.getByRole("button", { name: "炊飯器" }).click();
  await hireSheet.getByRole("button", { name: "炊飯器をむかえる" }).click();
  await expect(page.getByRole("dialog", { name: "ようこそ！" })).toBeVisible();
  await page.getByRole("button", { name: "閉じる" }).click();

  await page.getByRole("link", { name: "設定" }).click();
  await page.getByRole("button", { name: /うちの会社をのぞく/ }).click();
  const org = page.getByRole("dialog", { name: "株式会社 佐藤家" });
  await expect(org.getByText("佐藤さん（あなた）")).toBeVisible();
  await expect(org.getByText("炊飯器")).toBeVisible();

  // 再読み込みしても残る(端末に保存されている)
  await page.reload();
  await expect(page.getByText("いまは見本の家を表示しています。")).toHaveCount(0);
});
