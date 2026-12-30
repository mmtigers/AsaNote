import { expect, test } from "@playwright/test";

// 静的な HTML に「今日」を描くと、ビルドした日と別の日に開いたとき、端末の描画と食い違って React のエラー(#418)になる。
// 日付を最初から出す画面は ClientOnly で包む(docs/MONOREPO.md「日付と『今日』の基準」)。
const PATHS = ["/", "/stats", "/settings/data"];

for (const path of PATHS) {
  test(`${path}: ビルドした日の日付を HTML に残さず、別の日に開いても食い違わない`, async ({ page, request }) => {
    const html = await (await request.get(path)).text();
    expect(html).not.toMatch(/\d+月\d+日\([日月火水木金土]\)/);
    expect(html).not.toContain('type="date"');

    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // ビルドした日と必ず違う日にする。
    await page.clock.setFixedTime(Date.now() + 9 * 24 * 60 * 60 * 1000);
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
