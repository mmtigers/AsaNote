import { expect, test, type Page } from "@playwright/test";
import { FakeSupabase } from "./fakeSupabase";

// 主な流れ(docs/SPEC.md v0.3)。サーバーは偽物(e2e/fakeSupabase.ts)。本物の権限は supabase/tests/rls.test.sql で確かめる。

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/** 前のバージョン(v0.2)で端末に残っていた記録。ログインすると、家電だけが取り込まれる(§9.5)。 */
const V02 = JSON.stringify({
  v: 2,
  sample: false,
  company: { name: "山田家", president: "山田", family: 4, wage: 1100 },
  emps: [
    { id: "e1", no: 1, key: "fridge", year: 2019, usage: "normal", room: "kitchen", status: "active", since: null },
    { id: "e2", no: 2, key: "aircon", year: 2018, usage: "high", room: "living", status: "active", since: null },
  ],
  reports: [{ id: "r1", emp: "e1", date: "2026-12-01", kind: "extra" }],
  incidents: [],
  holidays: [],
  thanks: { "2026-11": true },
  care: { "e2:filter": "2026-10-01" },
});

async function start(page: Page, fake: FakeSupabase) {
  await fake.install(page);
  await page.goto("/");
  await page.getByRole("button", { name: "はじめる" }).click();
  const dialog = page.getByRole("dialog", { name: "かでんノートをはじめる" });
  await dialog.getByLabel("苗字").fill("佐藤");
  await dialog.getByRole("button", { name: "はじめる" }).click();
  await expect(page.getByRole("heading", { name: /記録する/ })).toBeVisible();
}

/** 送り終えるまで待つ。その前に移ると、離れる確認(beforeunload。#708)が出て移れない(偽のサーバーに入っても、応答が画面に届く前のことがある)。 */
const settled = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(true);

async function record(page: Page, empName: string, kind: string) {
  // ①やることをえらぶ → ②家電をえらぶ → ③中身
  await page.getByRole("link", { name: "記録する" }).click();
  await page.getByRole("button", { name: new RegExp(`^${kind}`) }).click();
  await page.getByRole("button", { name: empName, exact: true }).click();
}

test("ログインしていないと、どの画面もログインの案内を出す", async ({ page }) => {
  await new FakeSupabase().install(page, { signedIn: false });
  await page.goto("/");
  await expect(page.getByText("ログインして、うちの家電の履歴をのこそう")).toBeVisible();
  await page.goto("/history");
  await expect(page.getByRole("link", { name: "ログインする" })).toBeVisible();
  await page.getByRole("link", { name: "ログインする" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("ログインして家が無ければ、はじめるから家を作れる。再読み込みしても残る", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /うちの家をつくる/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "家族のグループに入る" })).toHaveAttribute("href", "/settings/family");

  await page.getByRole("button", { name: "はじめる" }).click();
  const dialog = page.getByRole("dialog", { name: "かでんノートをはじめる" });
  await dialog.getByLabel("苗字").fill("佐藤");
  await dialog.getByRole("button", { name: "はじめる" }).click();
  await expect(page.getByRole("heading", { name: /記録する/ })).toBeVisible();
  await expect.poll(() => fake.rows("kaden_homes").map((h) => h.name)).toEqual(["佐藤家"]);
  await expect.poll(() => fake.rows("kaden_appliances").length).toBe(3);
  await settled(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: /記録する/ })).toBeVisible();
});

test("前のバージョンの記録は、家電だけ取り込み、端末の記録は消さない", async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.addInitScript((json) => {
    if (!window.sessionStorage.getItem("seeded")) {
      window.localStorage.setItem("kaden-note:state", json);
      window.sessionStorage.setItem("seeded", "1");
    }
  }, V02);
  await settled(page);
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: /お手入れの時期/ })).toBeVisible();
  expect(fake.rows("kaden_homes").map((h) => h.name)).toEqual(["山田家"]);
  expect(fake.rows("kaden_appliances")).toHaveLength(2);
  expect(fake.rows("kaden_events")).toHaveLength(0);
  expect(await page.evaluate(() => window.localStorage.getItem("kaden-note:state"))).not.toBeNull();
});

test("買ったを残すと、履歴と家電のくわしい画面に出て、再読み込みしても残る", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await expect.poll(() => fake.rows("kaden_appliances").length).toBe(3);

  await record(page, "冷蔵庫", "買った");
  await page.getByLabel("金額（円・税込）").fill("98000");
  await page.getByLabel("お店").fill("〇〇電器");
  await page.getByLabel("保証の期限").fill("2031-01-01");
  await page.getByLabel("メモ").fill("新生活で購入");
  await page.getByRole("button", { name: "買ったを残す" }).click();
  await expect(page.getByRole("status")).toHaveText("買ったを残しました");
  await expect.poll(() => fake.rows("kaden_events")[0]).toMatchObject({ kind: "bought", amount: 98000, shop: "〇〇電器", warranty_until: "2031-01-01", memo: "新生活で購入" });

  await expect(page).toHaveURL(/\/appliance\?id=/);
  await expect(page.getByText("98,000円").first()).toBeVisible();
  await expect(page.getByText("保証：2031-01-01まで")).toBeVisible();

  await page.getByRole("link", { name: "履歴" }).click();
  await expect(page.getByText("冷蔵庫を買った")).toBeVisible();
  await settled(page);
  await page.reload();
  await expect(page.getByText("冷蔵庫を買った")).toBeVisible();
});

test("記録する: やること→家電→中身の順。買ったからは新しい家電もふやせる", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await page.getByRole("link", { name: "記録する" }).click();
  await expect(page.getByRole("heading", { name: /① やることをえらぶ/ })).toBeVisible();
  await page.getByRole("button", { name: /^買った/ }).click();
  await expect(page).toHaveURL(/\/\?kind=bought$/);
  await expect(page.getByRole("heading", { name: /② 家電をえらぶ/ })).toBeVisible();
  await page.getByRole("button", { name: "＋ 新しい家電をふやす" }).click();
  const dialog = page.getByRole("dialog", { name: "家電をふやす" });
  await dialog.getByRole("button", { name: "テレビ" }).click();
  await dialog.getByRole("button", { name: "家電をふやす" }).click();
  await expect(page.getByRole("heading", { name: /③ 中身/ })).toBeVisible();
  await expect(page).toHaveURL(/kind=bought&emp=/);
  await page.getByRole("button", { name: "‹ 家電をえらびなおす" }).click();
  await expect(page.getByRole("heading", { name: /② 家電をえらぶ/ })).toBeVisible();
});

test("こわれた→故障中、なおした→使用中に戻る", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await record(page, "エアコン", "こわれた");
  await page.getByLabel("メモ").fill("電源が入らない");
  await page.getByRole("button", { name: "こわれたを残す" }).click();
  await expect(page.getByText("故障中").first()).toBeVisible();

  await page.getByRole("link", { name: "🔧 なおした" }).first().click();
  await page.getByLabel("金額（円・税込）").fill("12000");
  await page.getByRole("button", { name: "なおしたを残す" }).click();
  await expect(page.getByText("使用中").first()).toBeVisible();
  await expect(page.getByText("12,000円").first()).toBeVisible();
  await expect.poll(() => fake.rows("kaden_events").map((e) => e.kind).sort()).toEqual(["broke", "repaired"]);
});

test("お手入れは、履歴の上の「やった」でも残せる", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await page.getByRole("link", { name: "履歴" }).click();
  await page.getByRole("button", { name: "やった" }).first().click();
  await expect.poll(() => fake.rows("kaden_events").filter((e) => e.kind === "care").length).toBe(1);
  await expect(page.getByText(/を お手入れした|をお手入れした/).first()).toBeVisible();
});

test("手放すと、一覧から外れて「手放した家電」に移る", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await record(page, "洗濯機", "手放した");
  await page.getByRole("button", { name: "手放したを残す" }).click();
  await expect(page).toHaveURL(/\/appliances$/);
  await expect(page.getByText("手放した家電（1台）")).toBeVisible();
  await expect(page.getByRole("heading", { name: /うちの家電/, level: 2 })).toContainText("2台");
});

test("写真を付けて残せる。外すと実体も消える", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await record(page, "冷蔵庫", "買った");
  await page.locator("#evPhoto").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "買ったを残す" }).click();
  await expect.poll(() => fake.rows("kaden_event_photos").length).toBe(1);
  expect(fake.files.size).toBe(1);
  const path = String(fake.rows("kaden_event_photos")[0]!.path);
  expect(path).toMatch(/^11111111-1111-4111-8111-111111111111\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);

  await page.getByRole("button", { name: /写真1枚/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "この写真を外す" }).click();
  // 「直す」を押すまでは外さない(押さずに閉じれば写真は残る。#516)。
  expect(fake.rows("kaden_event_photos").length).toBe(1);
  await dialog.getByRole("button", { name: "直す" }).click();
  await expect.poll(() => fake.rows("kaden_event_photos").length).toBe(0);
  await expect.poll(() => fake.files.size).toBe(0);
});

test("できごとを直して、消せる", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await record(page, "冷蔵庫", "お手入れした");
  await page.getByRole("button", { name: "お手入れしたを残す" }).click();
  await page.getByRole("link", { name: "履歴" }).click();
  await page.getByRole("button", { name: /冷蔵庫をお手入れした/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("メモ").fill("パッキンもふいた");
  await dialog.getByRole("button", { name: "直す" }).click();
  await expect.poll(() => fake.rows("kaden_events")[0]?.memo).toBe("パッキンもふいた");

  await page.getByRole("button", { name: /冷蔵庫をお手入れした/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "このできごとを消す" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "できごとを消す" }).click();
  await expect.poll(() => fake.rows("kaden_events").length).toBe(0);
});

test("記録を送れなかったら「残しました」を出さず、入力を残して「もう一度送る」を出す(#588)", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  const url = "https://placeholder.supabase.co/rest/v1/kaden_events*";
  await page.route(url, (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"boom"}' }) : route.fallback(),
  );
  await record(page, "冷蔵庫", "こわれた");
  await page.getByLabel("メモ").fill("電源が入らない");
  await page.getByRole("button", { name: "こわれたを残す" }).click();
  await expect(page.getByRole("button", { name: "もう一度送る" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /③ 中身/ })).toBeVisible();
  await expect(page.getByLabel("メモ")).toHaveValue("電源が入らない");
  expect(fake.rows("kaden_events")).toHaveLength(0);

  await page.unroute(url);
  await page.getByRole("button", { name: "もう一度送る" }).click();
  await expect(page.getByRole("status")).toHaveText("こわれたを残しました");
  await expect.poll(() => fake.rows("kaden_events").length).toBe(1);
});

test("保存に失敗したら知らせを出し、サーバーの状態に戻す", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await page.route("https://placeholder.supabase.co/rest/v1/kaden_events*", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"boom"}' }) : route.fallback(),
  );
  await page.getByRole("link", { name: "履歴" }).click();
  await page.getByRole("button", { name: "やった" }).first().click();
  await expect(page.locator(".notice")).toBeVisible();
  expect(fake.rows("kaden_events")).toHaveLength(0);
});

test("下のタブに押せない枠は無い。最初の画面は「記録する」", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  // 押しても何も起きない「検討中」の枠は置かない(#531)。
  await expect(nav.getByText("検討中")).toHaveCount(0);
  await expect(nav.getByRole("link")).toHaveCount(4);
  await expect(nav.getByRole("link", { name: /記録する/ })).toHaveAttribute("aria-current", "page");
  // 「家電」のタブから家電の一覧へ。家電の詳しい画面でも「家電」が選ばれた状態(#591)。上の「← 家電の一覧」で戻れる(#592)。
  await nav.getByRole("link", { name: /家電/ }).click();
  await expect(page).toHaveURL(/\/appliances$/);
  await expect(nav.getByRole("link", { name: /家電/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: /冷蔵庫/ }).first().click();
  await expect(page).toHaveURL(/\/appliance\?id=/);
  await expect(nav.getByRole("link", { name: /家電/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "← 家電の一覧" }).click();
  await expect(page).toHaveURL(/\/appliances$/);
});

test("/record は、ホーム（記録する）へ引き継ぐ", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await settled(page);
  await page.goto("/record?emp=nope");
  await expect(page).toHaveURL(/\/\?emp=nope$/);
});

test("設定: カードから、うちのこと・家族・アカウント・ほかのノート・データ・うらメニューへ行ける", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await page.getByRole("link", { name: "設定" }).click();
  for (const t of ["うちのこと", "家族", "アカウント", "ほかのノート", "データ", "うちの会社をのぞく", "更新履歴"]) {
    await expect(page.getByRole("link", { name: new RegExp(t) }).first()).toBeVisible();
  }
  await page.getByRole("link", { name: /うちのこと/ }).click();
  await page.getByLabel("おうちの名前（〇〇家）").fill("鈴木家");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect.poll(() => fake.rows("kaden_homes").map((h) => h.name)).toEqual(["鈴木家"]);
  await settled(page);
  await page.goto("/settings/company");
  await expect(page.getByText("佐藤さん（あなた）").or(page.getByText(/さん（あなた）/))).toBeVisible();
  await settled(page);
  await page.goto("/settings/data");
  await expect(page.getByRole("button", { name: "書き出す" })).toBeVisible();
  await settled(page);
  await page.goto("/settings/apps");
  await expect(page.getByText(/かでんノート/).first()).toBeVisible();
});

test("送っている間にページを離れようとすると確認が出る。送り終えたら出ない(#708)", async ({ page }) => {
  const fake = new FakeSupabase();
  await start(page, fake);
  await expect.poll(() => fake.rows("kaden_appliances").length).toBe(3);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("https://placeholder.supabase.co/rest/v1/kaden_events*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.fallback();
  });
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.type());
    void d.dismiss();
  });

  await record(page, "冷蔵庫", "こわれた");
  await page.getByRole("button", { name: "こわれたを残す" }).click();
  await expect(page.getByText("こわれたを残しました")).toHaveCount(0);
  await page.evaluate(() => window.location.reload());
  await expect.poll(() => dialogs).toEqual(["beforeunload"]);

  release();
  await expect(page.getByText("こわれたを残しました")).toBeVisible();
  await settled(page);
  await page.reload();
  expect(dialogs).toHaveLength(1);
  expect(fake.rows("kaden_events")).toHaveLength(1);
});
