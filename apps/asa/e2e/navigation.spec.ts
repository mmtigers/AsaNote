import { expect, test } from "@playwright/test";

// 下部ナビ: 「記録する」は真ん中の丸いボタン。各タブから、記録が1件も無い状態でも画面が開くこと。
test("下部ナビは「記録する」を真ん中に置き、各タブの画面が開く", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  const labels = await nav.getByRole("link").allTextContents();
  expect(labels.map((l) => l.trim())).toEqual(["📅これまで", "📊傾向", "📝記録する", "✉️連絡メモ", "⚙️設定"]);
  await expect(nav.getByRole("link", { name: /記録する/ })).toHaveAttribute("aria-current", "page");

  await nav.getByRole("link", { name: /連絡メモ/ }).click();
  await expect(page).toHaveURL(/\/memo$/);
  await expect(page.getByRole("heading", { name: "連絡メモ", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: /連絡メモ/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /記録する/ })).not.toHaveAttribute("aria-current", "page");

  // 「試したこと」はタブから外し、設定のカードから開く(#554)。開いている間は「設定」のタブを選んだ表示。
  await nav.getByRole("link", { name: /設定/ }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("link", { name: /試したこと/ }).click();
  await expect(page).toHaveURL(/\/rules$/);
  await expect(page.getByRole("heading", { name: "💡 試したこと" })).toBeVisible();
  await expect(page.getByText("ログインすると、家族で共有できます。")).toBeVisible();
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");

  await nav.getByRole("link", { name: /記録する/ }).click();
  await expect(page.getByRole("button", { name: "今日の様子を記録する" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

// 設定: カテゴリのカードから各画面へ移り、「← もどる」で戻れる。下の画面でも「設定」のタブが選ばれたまま。
test("設定のカードから各画面へ移り、戻れる。古い /group は家族の画面へ移す", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "メインメニュー" });

  await expect(page.getByRole("heading", { name: "設定" })).toBeVisible();
  await page.getByRole("link", { name: /通知/ }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole("heading", { name: "通知" })).toBeVisible();
  // 未ログインなので、中身の代わりにログインへの導線を出す。
  await expect(page.getByRole("link", { name: "ログインする" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: "← もどる" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("link", { name: /更新履歴/ }).click();
  await expect(page.getByRole("heading", { name: "更新履歴" })).toBeVisible();
  // 更新履歴は設定の外のパスだが、「設定」のタブの中として扱う(#535)。
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");

  // 書き出しは 設定 › データ(/settings/data)へ移した。古い /export は新しい画面へ移す(#538)。
  await page.goto("/export");
  await expect(page).toHaveURL(/\/settings\/data$/);
  await expect(page.getByRole("heading", { name: "記録をエクスポート" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");

  await page.goto("/group");
  await expect(page).toHaveURL(/\/settings\/family$/);
  await expect(page.getByRole("heading", { name: "家族" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
