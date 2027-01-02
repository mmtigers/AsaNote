import { expect, test, type Page } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// ログイン後の主な流れ(記録 → スタンプ → 場所の画面)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限は supabase/tests/rls.test.sql で確かめる。場所の検索(/api/places/*)は、候補なしで返す。

function tabi() {
  return new FakeSupabase({
    defaults: { tabi_ratings: { user_id: USER_ID } },
    children: {
      tabi_places: [{ table: "tabi_visits", key: "place_id" }],
      tabi_visits: [
        { table: "tabi_ratings", key: "visit_id" },
        { table: "tabi_visit_children", key: "visit_id" },
        { table: "tabi_visit_photos", key: "visit_id" },
      ],
    },
  });
}

async function start(page: Page, fake: FakeSupabase) {
  await fake.install(page);
  await page.route("**/api/places/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ suggestions: [] }) }));
}

/** 「記録」の「行った」から、記録の画面を開く。 */
async function openRecord(page: Page) {
  await page.goto("/");
  await page.getByRole("navigation", { name: "メインメニュー" }).getByRole("link", { name: /記録/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: /行った/ }).click();
  await expect(page).toHaveURL(/\/record$/);
  await expect(page.getByLabel("場所の名前")).toBeVisible();
}

test("行った場所を記録するとスタンプが押され、一覧と場所の画面に出る", async ({ page }) => {
  const fake = tabi();
  await start(page, fake);
  await openRecord(page);

  await page.getByLabel("場所の名前").fill("姫路城");
  await page.getByLabel("都道府県").selectOption({ label: "兵庫県" });
  await page.getByRole("button", { name: "また行きたい" }).click();
  await page.getByRole("button", { name: "保存する" }).click();

  const stamp = page.getByRole("dialog", { name: "スタンプを押しました" });
  await expect(stamp).toBeVisible();
  await expect.poll(() => fake.rows("tabi_places").map((p) => [p.name, p.country, p.pref])).toEqual([["姫路城", "JP", "28"]]);
  expect(fake.rows("tabi_visits")).toHaveLength(1);
  expect(fake.rows("tabi_ratings").map((r) => [r.user_id, r.rating])).toEqual([[USER_ID, 1]]);

  await stamp.getByRole("button", { name: "とじる" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await page.getByRole("link", { name: /姫路城/ }).click();
  await expect(page.getByRole("heading", { name: "姫路城" })).toBeVisible();
});

test("登録済みの場所は名前の候補から選ぶと、場所を増やさずに行った日だけ足す", async ({ page }) => {
  const fake = tabi();
  const placeId = fake.newId();
  fake.rows("tabi_places").push({
    id: placeId,
    created_by: USER_ID,
    name: "姫路城",
    country: "JP",
    pref: "28",
    city: null,
    city_code: null,
    g_place_id: null,
    wanted: false,
    want_note: null,
    shared: false,
    created_at: "2026-11-01T00:00:00Z",
  });
  const visitId = fake.newId();
  fake.rows("tabi_visits").push({ id: visitId, place_id: placeId, created_by: USER_ID, visited_on: "2026-11-01", with_whom: [], memo: null, created_at: "2026-11-01T00:00:00Z" });
  fake.rows("tabi_ratings").push({ visit_id: visitId, user_id: USER_ID, rating: 2, created_at: "2026-11-01T00:00:00Z" });
  await start(page, fake);
  await openRecord(page);

  await page.getByLabel("場所の名前").fill("姫路");
  await page.getByRole("list", { name: "登録済みの場所" }).getByRole("button", { name: /姫路城/ }).click();
  await expect(page.getByRole("heading", { name: "行った日を足す" })).toBeVisible();
  await page.getByRole("button", { name: "また行きたい" }).click();
  await page.getByRole("button", { name: "保存する" }).click();

  await expect(page.getByRole("dialog", { name: "スタンプを押しました" })).toBeVisible();
  await expect.poll(() => fake.rows("tabi_visits").length).toBe(2);
  expect(fake.rows("tabi_places")).toHaveLength(1);
  expect(fake.rows("tabi_visits").every((v) => v.place_id === placeId)).toBe(true);
});
