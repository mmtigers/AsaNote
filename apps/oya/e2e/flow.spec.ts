import { expect, test, type Page } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// 親(記録する人)がログインしたあとの主な流れ(今日の記録をつける → 完了 / 途中で保存)。
// サーバーは偽物(e2e/fakeSupabase.ts)。本物の権限と写真の選び方は supabase/tests/rls.test.sql で確かめる。

const FAMILY_ID = "33333333-3333-4333-8333-333333333333";

function parent() {
  const fake = new FakeSupabase({
    defaults: {
      oya_records: { breakfast: null, lunch: null, dinner: null, medication: null, went_out: null, shopping: null, hospital: null, condition: null, memo: null, completed_at: null },
    },
  });
  fake.rows("oya_members").push({ user_id: USER_ID, family_id: FAMILY_ID, role: "parent", display_name: "母", joined_at: "2026-12-01T00:00:00Z" });
  // complete_oya_record の代わり: その日の記録を完了にする(孫の写真は登録していないので、写真は無し)。
  fake.rpc("complete_oya_record", (body) => {
    const completedAt = new Date().toISOString();
    for (const r of fake.rows("oya_records")) {
      if (r.user_id === USER_ID && r.record_date === body.p_record_date) r.completed_at ??= completedAt;
    }
    return [{ completed_at: completedAt, photo_id: null, storage_path: null }];
  });
  return fake;
}

async function choose(page: Page, group: string, choice: string) {
  await page.getByRole("radiogroup", { name: group }).getByRole("radio", { name: choice, exact: true }).click();
}

test("今日の記録をつけて完了すると、完了の画面が出て、ホームが「完了」に変わる", async ({ page }) => {
  const fake = parent();
  await fake.install(page);
  await page.goto("/");
  await page.getByRole("link", { name: /今日の記録をつける/ }).click();
  await expect(page).toHaveURL(/\/record\?date=\d{4}-\d{2}-\d{2}$/);

  await choose(page, "朝食", "食べた");
  await choose(page, "お薬", "飲んだ");
  await choose(page, "体調", "よい");
  await page.getByRole("button", { name: "記録を完了する" }).click();

  await expect(page.getByRole("heading", { name: "記録しました。おつかれさまでした" })).toBeVisible();
  await expect(page.getByText("今日の写真はありません。記録は保存されています。")).toBeVisible();
  await expect.poll(() => fake.rows("oya_records").map((r) => [r.breakfast, r.medication, r.condition, !!r.completed_at])).toEqual([["ate", "taken", "good", true]]);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /今日の記録を見る・直す/ })).toBeVisible();
});

test("途中で保存すると、開き直しても選んだものが残り、何度保存しても1日1件のまま", async ({ page }) => {
  const fake = parent();
  await fake.install(page);
  await page.goto("/");
  await page.getByRole("link", { name: /今日の記録をつける/ }).click();

  await choose(page, "昼食", "少し食べた");
  await page.getByRole("button", { name: "途中で保存する" }).click();
  await expect(page.getByText("保存しました。")).toBeVisible();
  await expect.poll(() => fake.rows("oya_records").map((r) => [r.lunch, r.completed_at])).toEqual([["little", null]]);

  // 端末の下書きではなく、サーバーの記録から出ることを確かめるため、下書きを消して開き直す。
  await page.evaluate(() => {
    for (const key of Object.keys(window.localStorage)) if (!key.startsWith("sb-")) window.localStorage.removeItem(key);
  });
  await page.reload();
  await expect(page.getByText("途中まで保存しています")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "昼食" }).getByRole("radio", { name: "少し食べた", exact: true })).toHaveAttribute("aria-checked", "true");

  await choose(page, "夕食", "食べた");
  await page.getByRole("button", { name: "途中で保存する" }).click();
  await expect.poll(() => fake.rows("oya_records").map((r) => [r.lunch, r.dinner])).toEqual([["little", "ate"]]);
});
