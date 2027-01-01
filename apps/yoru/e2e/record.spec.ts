import { expect, test } from "@playwright/test";
import { failOnAppErrors, openHome, todayCell } from "./helpers";

test.describe("記録の基本の流れ(ログイン無し)", () => {
  test("様子と時刻とメモを入れて保存すると、ホームに結果が出て、タイムラインにも並ぶ", async ({ page }) => {
    const assertNoErrors = failOnAppErrors(page);
    await openHome(page);

    await todayCell(page).click();
    const save = page.getByRole("button", { name: "✓ この日の記録を保存する" });
    // 様子を選ぶまでは保存できない。
    await expect(save).toBeDisabled();

    await page.getByRole("button", { name: /少し荒れた/ }).first().click();
    await expect(save).toBeEnabled();

    // 節目は時間帯のボタンをタップするだけ(消灯: 20時より前 / 20〜21時 / 21時以降)。
    await page.getByRole("button", { name: "20〜21時", exact: true }).last().click();
    await page.getByLabel("メモ").fill("E2Eテストの記録です");
    await save.click();

    // ホームに戻り、カレンダーの今日に記録の印が付く。
    await expect(todayCell(page)).toHaveAccessibleName(/記録あり/);

    // タイムラインにも並ぶ。
    await page.getByRole("link", { name: /これまで/ }).click();
    await expect(page.getByRole("heading", { name: "これまでの記録" })).toBeVisible();
    await expect(page.getByText(/20〜21時に消灯/)).toBeVisible();
    await expect(page.getByText("E2Eテストの記録です")).toBeVisible();

    assertNoErrors();
  });

  test("保存した記録を開き直すと、入力した内容が残っている", async ({ page }) => {
    await openHome(page);
    await todayCell(page).click();
    await page.getByRole("button", { name: /穏やか/ }).first().click();
    await page.getByLabel("メモ").fill("あとで見返す");
    await page.getByRole("button", { name: "✓ この日の記録を保存する" }).click();
    await expect(todayCell(page)).toHaveAccessibleName(/記録あり/);

    // 開き直す(再読み込み相当)。保存済みの記録は IndexedDB に残っている。
    await page.goto("/");
    await todayCell(page).click();
    await expect(page.getByLabel("メモ")).toHaveValue("あとで見返す");
    await expect(page.getByRole("button", { name: /穏やか/ }).first()).toHaveAttribute("aria-pressed", "true");
  });

  test("途中でもどると下書きが残り、ナビに入力途中の印が付く", async ({ page }) => {
    await openHome(page);
    await todayCell(page).click();
    await page.getByLabel("メモ").fill("書きかけのメモ");

    await page.getByRole("link", { name: /これまで/ }).click();
    await expect(page.getByText("入力途中の記録があります")).toBeAttached();

    // 下書きがあるときは、ホームに戻るとそのままフォームが開く。
    // 記録が無い「これまで」には画面の中にも「記録する」のボタンが出る(#542)ので、下部ナビの中で押す。
    await page.getByRole("navigation", { name: "メインメニュー" }).getByRole("link", { name: /ホーム/ }).click();
    await expect(page.getByLabel("メモ")).toHaveValue("書きかけのメモ");
  });

  for (const from of ["calendar", "editLink"] as const) {
    test(`記録の途中で「ホーム」を押すとカレンダーへ戻り、続きから再開できる(${from})`, async ({ page }) => {
      await openHome(page);
      if (from === "calendar") {
        await todayCell(page).click();
      } else {
        const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE"));
        await page.goto(`/?date=${today}`);
      }
      await page.getByLabel("メモ").fill("途中のメモ");

      const home = page.getByRole("navigation", { name: "メインメニュー" }).getByRole("link", { name: /ホーム/ });
      const hint = page.getByText("日付をタップすると、記録できます");
      await home.click();
      await expect(hint).toBeVisible();
      // 遅れて記録の画面へ戻ったりしない。
      await page.waitForTimeout(500);
      await expect(hint).toBeVisible();
      await page.getByRole("button", { name: "続ける" }).click();
      await expect(page.getByLabel("メモ")).toHaveValue("途中のメモ");

      await home.click();
      await expect(hint).toBeVisible();
      await todayCell(page).click();
      await expect(page.getByLabel("メモ")).toHaveValue("途中のメモ");
    });
  }

  test("別の日の入力途中が残っているとき、ほかの日をタップすると捨ててよいか確かめる", async ({ page }) => {
    await openHome(page);
    await todayCell(page).click();
    await page.getByLabel("メモ").fill("今夜の途中");
    await page.getByRole("button", { name: /もどる/ }).click();
    await page.getByRole("button", { name: "前の月" }).click();

    const past = page.getByRole("button", { name: /^15日/ });
    await past.click();
    await page.getByRole("button", { name: "入力を続ける" }).click();
    await expect(past).toBeVisible();
    // やめたときは、下書きが残ったまま。
    await expect(page.getByRole("button", { name: "続ける", exact: true })).toBeVisible();

    await past.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "捨てる" }).click();
    await expect(page.getByLabel("メモ")).toHaveValue("");
    // 確認のダイアログの後片付けで、開いた記録の画面が閉じたりしない。
    await page.waitForTimeout(500);
    await expect(page.getByLabel("メモ")).toHaveValue("");
    await expect(page.getByText(/15日/).first()).toBeVisible();
  });
});
