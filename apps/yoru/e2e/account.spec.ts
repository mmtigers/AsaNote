import { expect, test } from "@playwright/test";
import { failOnAppErrors } from "./helpers";
import { installFakeSupabase, USER } from "./fakeSupabase";

// 退会(#290)。本物の Supabase は使わず、Edge Function(delete-account)の応答を fakeSupabase.ts で返す。

test("退会: 確認の文言を入れて退会すると、関数を呼び、この端末のデータを消して最初の画面へ戻る", async ({ page }) => {
  const assertNoErrors = failOnAppErrors(page);
  const fake = await installFakeSupabase(page, {
    tables: { children: [{ id: "c1", name: "ともや", created_by: USER.id, created_at: "2026-01-01T00:00:00Z" }] },
  });

  await page.goto("/settings/account");
  const section = page.getByRole("region", { name: "退会" });
  await section.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }).click();
  // 同じアカウントで消えるノートを、名前を挙げて全部並べる(#513)。
  await expect(section).toContainText("よるノート、あさノート、かざるノート");
  await expect(section.getByRole("link", { name: "書き出し" })).toHaveAttribute("href", "/settings/data");

  const submit = section.getByRole("button", { name: "退会する", exact: true });
  await expect(submit).toBeDisabled();
  await section.getByLabel(/と入力してください/).fill("退会する");
  await submit.click();

  await expect(page.getByText("退会しました")).toBeVisible();
  expect(fake.functionCalls).toEqual([{ name: "delete-account", body: { confirm: "退会する" } }]);

  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(page).toHaveURL(/\/$/);
  // セッション(supabase-js の localStorage)が消え、ログインしていない状態に戻る。
  expect(await page.evaluate(() => window.localStorage.getItem("sb-placeholder-auth-token"))).toBeNull();
  assertNoErrors();
});

test("ログアウト: 記録の画面には無く、設定 › アカウントから確認を経てログアウトする(#532)", async ({ page }) => {
  const assertNoErrors = failOnAppErrors(page);
  await installFakeSupabase(page);

  // 毎日使う記録の画面には、ログイン中の表示だけがあり、ログアウトのボタンは無い。
  await page.goto("/");
  await expect(page.getByText(USER.email)).toBeVisible();
  await expect(page.getByRole("button", { name: "ログアウト" })).toHaveCount(0);

  await page.goto("/settings/account");
  const account = page.getByRole("region", { name: "ログイン中のアカウント" });
  await account.getByRole("button", { name: "ログアウト" }).click();

  // 未同期が0件でも確認を出す。やめると、ログインしたまま。
  const dialog = page.getByRole("alertdialog", { name: "ログアウトしますか" });
  await expect(dialog).toContainText("メールのリンクでログインし直す");
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem("sb-placeholder-auth-token"))).not.toBeNull();

  await account.getByRole("button", { name: "ログアウト" }).click();
  await page.getByRole("alertdialog", { name: "ログアウトしますか" }).getByRole("button", { name: "ログアウトする" }).click();
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem("sb-placeholder-auth-token"))).toBeNull();
  assertNoErrors();
});

test("設定 › アカウントで、端末とクラウドの記録の件数がそろっているか確かめられる(#715)", async ({ page }) => {
  const assertNoErrors = failOnAppErrors(page);
  const fake = await installFakeSupabase(page);
  await page.goto("/settings/account");

  await page.getByRole("button", { name: "クラウドの記録とそろっているか確かめる" }).click();
  await expect(page.getByText("この端末 0件・クラウド 0件。そろっています。")).toBeVisible();

  // ほかの端末で増えた記録は、確かめるときに取り込んでから数える。
  const date = "2026-10-05";
  fake.tables.evening_records = [
    { id: "r1", user_id: USER.id, child_id: null, record_date: date, times: {}, created_at: `${date}T12:00:00Z`, updated_at: `${date}T12:00:00Z` },
  ];
  await page.getByRole("button", { name: "クラウドの記録とそろっているか確かめる" }).click();
  await expect(page.getByText("この端末 1件・クラウド 1件。そろっています。")).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assertNoErrors();
});
