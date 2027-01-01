import { expect, test } from "@playwright/test";
import { openTodayRecord } from "./helpers";

// 記録フォームの入力→保存→タイムライン反映の一連の流れ。ログイン不要な
// オフライン専用の範囲のみを対象とする(ログイン前提のグループE2Eは別Issue)。
test("記録フォームに入力して保存すると、ホームとタイムラインの両方に反映される", async ({ page }) => {
  await page.goto("/");

  await openTodayRecord(page);

  // 結果の選択は同じページ内で完結し、画面遷移しない。選ぶと理由欄が現れる。
  await page.getByRole("button", { name: /スムーズ/ }).click();

  await page.getByRole("button", { name: "早寝早起きできた", exact: true }).click();

  // 出発時刻は3区分から選ぶ。選ぶとプレビューに区分名で反映される。
  await page.getByRole("button", { name: "8時より前", exact: true }).click();
  await expect(page.getByText("8時より前に出発")).toBeVisible();

  const memo = "E2Eテストからのメモ";
  await page.getByLabel("メモ欄").fill(memo);

  await page.getByRole("button", { name: "この日の記録を保存する" }).click();
  // 起床時刻が未入力のため保存前の確認が出る(日曜・祝日でも同じ確認にまとまる)。
  await page.getByRole("button", { name: "このまま保存する" }).click();

  // ホームへ戻り、カレンダーの今日に記録の印が付く。もう一度タップすると、保存した内容が入った状態で開く
  const today = page.locator('button[aria-current="date"]');
  await expect(today).toHaveAccessibleName(/記録あり\(スムーズ\)/);
  await today.click();
  await expect(page.getByLabel("メモ欄")).toHaveValue(memo);
  await page.getByRole("button", { name: "← もどる" }).click();
  await expect(today).toBeVisible();

  // タイムラインにも反映される
  await page.getByRole("link", { name: "これまで" }).click();
  await expect(page).toHaveURL(/\/timeline$/);
  await expect(page.getByText(memo)).toBeVisible();
  await expect(page.getByText("早寝早起きできた")).toBeVisible();

  // カードをタップすると、その日の記録の編集画面が開く(削除はゴミ箱アイコン側)
  await expect(page.getByRole("button", { name: /の記録を削除する$/ })).toBeVisible();
  await page.getByRole("link", { name: /の記録を編集する$/ }).click();
  await expect(page).toHaveURL(/\/\?date=/);
  await expect(page.getByRole("button", { name: "この日の記録を保存する" })).toBeVisible();
});

// 記録の途中で下部ナビの「ホーム」を押すと、「← もどる」と同じくカレンダーへ戻り、入力は下書きに残る(#514)。
// 「/」で開いたときと、編集リンク(/?date=…)で開いたときの両方で確かめる。
for (const from of ["calendar", "editLink"] as const) {
  test(`記録の途中で「ホーム」を押すとカレンダーへ戻り、続きから再開できる(${from})`, async ({ page }) => {
    await page.goto("/");
    if (from === "calendar") {
      await openTodayRecord(page);
    } else {
      const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE"));
      await page.goto(`/?date=${today}`);
    }
    await page.getByLabel("メモ欄").fill("途中のメモ");

    const home = page.getByRole("link", { name: /ホーム/ });
    await home.click();
    const hint = page.getByText("日付をタップすると、記録できます");
    await expect(hint).toBeVisible();
    // 遅れて記録の画面へ戻ったりしない。
    await page.waitForTimeout(500);
    await expect(hint).toBeVisible();

    await page.getByRole("button", { name: "続ける" }).click();
    await expect(page.getByLabel("メモ欄")).toHaveValue("途中のメモ");

    // 何度行き来しても同じ。
    await home.click();
    await expect(hint).toBeVisible();
    await openTodayRecord(page);
    await expect(page.getByLabel("メモ欄")).toHaveValue("途中のメモ");
  });
}

test("過去の日付をタップすると、その日の記録の画面が空で開く。「今日」は今月へ戻すだけで、記録は開かない", async ({ page }) => {
  await page.goto("/");
  // 今日を記録してから、別の日を開く(前の日の内容が混ざらない)。
  await openTodayRecord(page);
  await page.getByRole("button", { name: /スムーズ/ }).click();
  await page.getByLabel("メモ欄").fill("今日のメモ");
  await page.getByRole("button", { name: "この日の記録を保存する" }).click();
  await page.getByRole("button", { name: "このまま保存する" }).click();

  const hint = page.getByText("日付をタップすると、記録できます");
  await expect(hint).toBeVisible();
  await page.getByRole("button", { name: "前の月" }).click();
  await page.getByRole("button", { name: /^15日/ }).click();
  await expect(page.getByText(/月15日\(.\)のきろく/)).toBeVisible();
  await expect(page.getByLabel("メモ欄")).toHaveValue("");

  // 何も入力せずに戻ると、下書きは残らず、その月のカレンダーに戻る。
  await page.getByRole("button", { name: "← もどる" }).click();
  await expect(hint).toBeVisible();
  await expect(page.getByRole("button", { name: "続ける" })).toHaveCount(0);

  await page.getByRole("button", { name: "今日", exact: true }).click();
  await expect(page.locator('button[aria-current="date"]')).toBeVisible();
  await expect(hint).toBeVisible();
});

test("別の日の入力途中が残っているとき、ほかの日をタップすると捨ててよいか確かめる", async ({ page }) => {
  await page.goto("/");
  await openTodayRecord(page);
  await page.getByLabel("メモ欄").fill("今日の途中");
  await page.getByRole("link", { name: /ホーム/ }).click();
  await page.getByRole("button", { name: "前の月" }).click();

  const past = page.getByRole("button", { name: /^15日/ });
  await past.click();
  await page.getByRole("button", { name: "入力を続ける" }).click();
  await expect(past).toBeVisible();

  await past.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "捨てる" }).click();
  await expect(page.getByText(/月15日\(.\)のきろく/)).toBeVisible();
  await expect(page.getByLabel("メモ欄")).toHaveValue("");
});

// 編集リンクで別の日を開くと、残した下書きとは別の入力になる。下書きに残せない入力を変えたまま「ホーム」を押すと、先に確かめる(#552)。
test("下書きに残せない入力があるとき、「ホーム」は捨ててよいか確かめてから戻る", async ({ page }) => {
  await page.goto("/");
  await openTodayRecord(page);
  await page.getByLabel("メモ欄").fill("今日の途中");
  await page.getByRole("link", { name: /ホーム/ }).click();
  await expect(page.getByRole("button", { name: "続ける" })).toBeVisible();

  await page.goto("/?date=2026-01-15");
  await page.getByLabel("メモ欄").fill("別の日の入力");
  const home = page.getByRole("link", { name: /ホーム/ });
  await home.click();
  await page.getByRole("button", { name: "入力を続ける" }).click();
  await expect(page.getByLabel("メモ欄")).toHaveValue("別の日の入力");

  await home.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "捨てる" }).click();
  await expect(page.getByText("日付をタップすると、記録できます")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "続ける" })).toBeVisible();
});
