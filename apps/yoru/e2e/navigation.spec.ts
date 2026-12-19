import { expect, test } from "@playwright/test";
import { failOnAppErrors } from "./helpers";

// 下部ナビの各ページが、記録が1件も無い状態でも例外なく開くこと(空表示の確認)。
const PAGES = [
  { link: /これまで/, heading: "これまでの記録" },
  { link: /傾向/, text: /記録がまだ無い/ },
  { link: /試したこと/, text: /試したこと/ },
  { link: /設定/, heading: "設定" },
];

test("全ページが空の状態でも開ける", async ({ page }) => {
  const assertNoErrors = failOnAppErrors(page);
  await page.goto("/");
  for (const target of PAGES) {
    await page.getByRole("navigation", { name: "メインメニュー" }).getByRole("link", { name: target.link }).click();
    if (target.heading) await expect(page.getByRole("heading", { name: target.heading })).toBeVisible();
    else await expect(page.getByText(target.text!).first()).toBeVisible();
  }
  assertNoErrors();
});

test("現在地のタブに aria-current が付く", async ({ page }) => {
  await page.goto("/timeline");
  // 記録が無いときは画面の中にも「記録する」のボタンが出る(#542)ので、下部ナビの中で探す。
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  await expect(nav.getByRole("link", { name: /これまで/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /記録する/ })).not.toHaveAttribute("aria-current", "page");
});

test("書き出しは 設定 › データ にあり、古い /export から移る。更新履歴とともに「設定」のタブが選ばれる", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  // 古い /export は新しい画面へ移す(#538)。
  await page.goto("/export");
  await expect(page).toHaveURL(/\/settings\/data$/);
  await expect(page.getByRole("heading", { name: "記録をエクスポート" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");
  // 更新履歴は設定の外のパスだが、「設定」のタブの中として扱う(#535)。
  await page.goto("/updates");
  await expect(nav.getByRole("link", { name: /設定/ })).toHaveAttribute("aria-current", "page");
});

test("サービスワーカーが登録され、manifest が読める", async ({ page, request }) => {
  await page.goto("/");
  const registered = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  expect(registered).toBe(true);

  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok(), `${icon.src} が取得できる`).toBe(true);
  }
});

test("更新履歴と、存在しないURLの専用画面が開く", async ({ page }) => {
  const assertNoErrors = failOnAppErrors(page);
  await page.goto("/");
  await page.getByRole("link", { name: /更新/ }).first().click();
  await expect(page.getByRole("heading", { name: "更新履歴" })).toBeVisible();
  await expect(page.getByText("よるノートを公開しました")).toBeVisible();

  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
  assertNoErrors();
});
