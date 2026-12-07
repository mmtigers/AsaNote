import { expect, test, type Page } from "@playwright/test";
import { sampleState } from "../src/lib/state";
import { FakeSupabase } from "./fakeSupabase";

// 主な流れ(docs/SPEC.md §6・§9)。サーバーは偽物(e2e/fakeSupabase.ts)。本物の権限は supabase/tests/rls.test.sql で確かめる。

/** v0.1 で端末に残っていた記録(見本ではない)。ログインすると、これが家として取り込まれる(§9.5)。 */
function v01Records() {
  const s = sampleState(new Date(), () => Math.random().toString(36).slice(2, 10));
  return JSON.stringify({ ...s, sample: false });
}

async function signInWithLocalRecords(page: Page, fake: FakeSupabase) {
  await fake.install(page);
  await page.addInitScript((json) => {
    if (!window.sessionStorage.getItem("seeded")) {
      window.localStorage.setItem("kaden-note:state", json);
      window.sessionStorage.setItem("seeded", "1");
    }
  }, v01Records());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /今月のはたらき/ })).toBeVisible();
}

test("ログインしていないと、どの画面もログインの案内を出す", async ({ page }) => {
  await new FakeSupabase().install(page, { signedIn: false });
  await page.goto("/");
  await expect(page.getByText("ログインして、うちの家電の毎日をのぞこう")).toBeVisible();
  await page.goto("/care");
  await expect(page.getByRole("link", { name: "ログインする" })).toBeVisible();
  await page.getByRole("link", { name: "ログインする" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("ログインして家が無ければ、はじめるから家を作れる。家族のグループに先に入る道もある", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /うちの家をつくる/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "家族のグループに入る" })).toHaveAttribute("href", "/settings/family");

  await page.getByRole("button", { name: "はじめる" }).click();
  const start = page.getByRole("dialog", { name: "かでんノートをはじめる" });
  await start.getByLabel("苗字").fill("佐藤");
  await start.getByRole("button", { name: "はじめる" }).click();
  await expect(page.getByRole("button", { name: /冷蔵庫/ }).first()).toBeVisible();
  await expect.poll(() => fake.rows("kaden_homes").map((h) => h.name)).toEqual(["佐藤家"]);
  await expect.poll(() => fake.rows("kaden_appliances").length).toBe(3);

  // 再読み込みしても、サーバーから同じ家が出る
  await page.reload();
  await expect(page.getByRole("button", { name: /冷蔵庫/ }).first()).toBeVisible();
});

test("この端末の v0.1 の記録は、ログインしたときに家として取り込み、端末から消す", async ({ page }) => {
  const fake = new FakeSupabase();
  await signInWithLocalRecords(page, fake);
  expect(fake.rows("kaden_homes").map((h) => h.name)).toEqual(["山田家"]);
  expect(fake.rows("kaden_appliances")).toHaveLength(12);
  expect(fake.rows("kaden_incidents")).toHaveLength(1);
  expect(await page.evaluate(() => window.localStorage.getItem("kaden-note:state"))).toBeNull();
});

test("できごとを決めると、サーバーにも残る", async ({ page }) => {
  const fake = new FakeSupabase();
  await signInWithLocalRecords(page, fake);
  const ev = page.getByRole("region", { name: "できごと：また開けっぱなし" });
  await ev.getByRole("button", { name: "家族にも注意する" }).click();
  await expect(ev.getByText("家族にも注意するにしました")).toBeVisible();
  await expect.poll(() => fake.rows("kaden_incidents")[0]?.pick).toBe(3);
});

test("家電の詳しい画面に社員証が出て、そこからきろくできる。「ちょっと困った」でできごとが起きる", async ({ page }) => {
  const fake = new FakeSupabase();
  await signInWithLocalRecords(page, fake);
  await page.getByRole("button", { name: /冷蔵庫/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "冷蔵庫さん" });
  await expect(dialog.getByText("株式会社 山田家")).toBeVisible();
  await dialog.getByRole("link", { name: /きょうのきろくをする/ }).click();
  await page.getByRole("button", { name: "作り置きが長持ち" }).click();
  await expect(page.getByRole("status")).toHaveText("冷蔵庫さん、てれています");

  await page.getByRole("link", { name: "きろくする" }).click();
  await page.getByRole("button", { name: "電子レンジ", exact: true }).click();
  await page.getByRole("button", { name: "卵が爆発した" }).click();
  await expect(page.getByRole("region", { name: "できごと：卵ばくはつ" })).toBeVisible();
  await expect.poll(() => fake.rows("kaden_incidents").map((i) => i.tpl).sort()).toEqual(["door", "egg"]);
  expect(fake.rows("kaden_reports").some((r) => r.tk === "mw_egg")).toBe(true);
});

test("ありがとう・お手入れ・うらメニュー", async ({ page }) => {
  const fake = new FakeSupabase();
  await signInWithLocalRecords(page, fake);
  await page.getByRole("link", { name: "ありがとう" }).click();
  await page.getByRole("button", { name: /みんなに「ありがとう」を伝える/ }).click();
  await expect(page.getByText("今月の「ありがとう」を伝えました。")).toBeVisible();
  await expect.poll(() => fake.rows("kaden_thanks").length).toBe(1);

  await page.getByRole("link", { name: "お手入れ" }).click();
  await expect(page.getByRole("heading", { name: /お手入れリスト/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "やった" }).first()).toBeVisible();
  const before = await page.getByRole("button", { name: "やった" }).count();
  await page.getByRole("button", { name: "やった" }).first().click();
  await expect(page.getByRole("button", { name: "やった" })).toHaveCount(before - 1);
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  // 見本では食洗機だけが「きょうやった」。もう1台がきょうになる
  await expect.poll(() => fake.rows("kaden_care").filter((c) => c.last_done === today).length).toBe(2);

  await page.getByRole("link", { name: "設定" }).click();
  await expect(page.getByRole("link", { name: /家族（グループ・招待）/ })).toBeVisible();
  await page.getByRole("button", { name: /うちの会社をのぞく/ }).click();
  await expect(page.getByRole("dialog", { name: "株式会社 山田家" }).getByText("山田さん（あなた）")).toBeVisible();
});

test("保存に失敗したら知らせを出し、サーバーの状態に戻す", async ({ page }) => {
  const fake = new FakeSupabase();
  await signInWithLocalRecords(page, fake);
  await page.route("https://placeholder.supabase.co/rest/v1/kaden_thanks*", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"boom"}' }) : route.fallback(),
  );
  await page.getByRole("link", { name: "ありがとう" }).click();
  await page.getByRole("button", { name: /みんなに「ありがとう」を伝える/ }).click();
  await expect(page.locator(".notice")).toBeVisible();
  await expect(page.getByRole("button", { name: /みんなに「ありがとう」を伝える/ })).toBeVisible();
});
