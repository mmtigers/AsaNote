import type { Page } from "@playwright/test";

/** ホームのカレンダーで、今日の日付をタップして記録の画面を開く。 */
export async function openTodayRecord(page: Page) {
  await page.locator('button[aria-current="date"]').click();
}
