import { expect, test } from "@playwright/test";
import { FakeSupabase, USER_ID } from "./fakeSupabase";

// ログイン後の主な流れ(観たいに足す → 観たを記録 → ランキング)。サーバーは偽物(e2e/fakeSupabase.ts)。
// 本物の権限は supabase/tests/rls.test.sql で確かめる。

/** 前に観て、1位にしてある映画を1本置く。 */
function seedRankedMovie(fake: FakeSupabase, title: string) {
  const id = fake.newId();
  fake.rows("eiga_movies").push({ id, created_by: USER_ID, title, genres: [], release_on: null, recommend_family: false, memo: "", created_at: "2026-11-01T00:00:00Z" });
  fake.rows("eiga_watches").push({
    id: fake.newId(),
    movie_id: id,
    watched_on: "2026-11-01",
    place: "home",
    venue: "",
    with_whom: "alone",
    rating: null,
    kids_reaction: null,
    comment: "",
    created_by: USER_ID,
    created_at: "2026-11-01T00:00:00Z",
  });
  fake.rows("eiga_rankings").push({ user_id: USER_ID, movie_id: id, rank_key: 1 });
}

test("観たいに映画を足すと一覧に出て、再読み込みしても残る", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto("/wants");
  await expect(page.getByRole("heading", { name: "観たい", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "＋ 足す" }).click();
  const editor = page.getByRole("dialog", { name: "観たい映画を足す" });
  await editor.getByLabel("題名").fill("星を数える人");
  await editor.getByRole("button", { name: "観たいに足す" }).click();
  await expect(editor).toBeHidden();

  await expect(page.getByRole("button", { name: /星を数える人/ })).toBeVisible();
  await expect.poll(() => fake.rows("eiga_movies").map((m) => m.title)).toEqual(["星を数える人"]);

  await page.reload();
  await expect(page.getByRole("button", { name: /星を数える人/ })).toBeVisible();
});

test("観たい映画を「観た」で記録すると、観たに出て、ランキングで前の映画と比べて順位が決まる", async ({ page }) => {
  const fake = new FakeSupabase();
  seedRankedMovie(fake, "前に観た映画");
  await fake.install(page);
  await page.goto("/wants");

  await page.getByRole("button", { name: "＋ 足す" }).click();
  const editor = page.getByRole("dialog", { name: "観たい映画を足す" });
  await editor.getByLabel("題名").fill("新しい映画");
  await editor.getByRole("button", { name: "観たいに足す" }).click();
  await expect(editor).toBeHidden();

  // 映画を開いて「観た」→ 記録する。
  await page.getByRole("button", { name: /新しい映画/ }).click();
  await page.getByRole("dialog", { name: "新しい映画" }).getByRole("button", { name: "🎫 観た" }).click();
  const record = page.getByRole("dialog", { name: "新しい映画を記録する" });
  await record.getByRole("button", { name: "記録する" }).click();
  await expect.poll(() => fake.rows("eiga_watches").length).toBe(2);

  // 続けて順位を聞かれる。前の映画よりよかったことにすると、1位に入る。
  const rank = page.getByRole("dialog", { name: "ランキングに入れる" });
  await expect(rank.getByText("どっちがよかった?")).toBeVisible();
  await rank.getByRole("button", { name: "新しい映画", exact: true }).click();
  await expect(page.getByText("1位に入りました")).toBeVisible();
  await expect.poll(() => fake.rows("eiga_rankings").length).toBe(2);

  // 観たい からは消え、観た に出る。
  await expect(page.getByRole("button", { name: /新しい映画/ })).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  await nav.getByRole("link", { name: /観た$/ }).click();
  await expect(page.getByRole("heading", { name: "観た", exact: true })).toBeVisible();
  await expect(page.getByText("新しい映画")).toBeVisible();

  // ランキングは 新しい映画 → 前に観た映画 の順。
  await nav.getByRole("link", { name: /ランキング/ }).click();
  await expect(page.getByRole("heading", { name: "ランキング", exact: true })).toBeVisible();
  await expect(page.locator("ol > li")).toHaveText([/新しい映画/, /前に観た映画/]);
});
