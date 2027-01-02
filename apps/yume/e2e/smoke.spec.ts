import { expect, test, type Page } from "@playwright/test";

// 本番ビルドを起動して、未ログインの画面・セキュリティヘッダ・PWA の配信を確かめる
// (ログイン後の操作は e2e/flow.spec.ts で、偽の Supabase を使って確かめる)。
// ビルド時の NEXT_PUBLIC_SUPABASE_URL(CI では placeholder)が接続先として許可される。
const SUPABASE_ORIGIN = "https://placeholder.supabase.co";

// ページ内で起きた CSP 違反(securitypolicyviolation)を集める。
async function collectViolations(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __cspViolations: string[] }).__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
        `${event.violatedDirective}: ${event.blockedURI}`
      );
    });
  });
  return () => page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations);
}

test("CSP などのセキュリティヘッダが付いている", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain(SUPABASE_ORIGIN);
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("ホーム・更新履歴・404 が表示でき、CSP に弾かれるものが無い", async ({ page }) => {
  const violations = await collectViolations(page);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /ゆめノート/ })).toBeVisible();
  // 水和・フォント・manifest・サービスワーカーまで一通り動く。
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toBeTruthy();

  await page.getByRole("link", { name: /更新しました|更新履歴/ }).click();
  await expect(page.getByRole("heading", { name: "更新履歴" })).toBeVisible();

  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();

  expect(await violations()).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("ホーム画面に追加するための manifest とアイコンを配信している", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("ゆめノート 〜いつかやりたいこと〜");
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  }
  expect((await request.get("/apple-touch-icon.png")).status()).toBe(200);
  expect((await request.get("/sw.js")).status()).toBe(200);
});

test("未ログインでは、ホームと設定からログイン画面へ進め、下のタブで画面を移れる", async ({ page }) => {
  const violations = await collectViolations(page);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await page.getByRole("link", { name: "ログインする" }).click();
  await expect(page.getByLabel("メールアドレス")).toBeVisible();

  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  await nav.getByRole("link", { name: /設定/ }).click();
  await expect(page.getByRole("heading", { name: "設定" })).toBeVisible();
  for (const card of ["家族", "お子さま", "自分の情報", "アカウント"]) {
    await page.getByRole("link", { name: new RegExp(card) }).click();
    await expect(page.getByText("この設定を使うにはログインが必要です。")).toBeVisible();
    await page.goBack();
  }

  await nav.getByRole("link", { name: /足す/ }).click();
  await expect(page.getByText("ゆめを足すには、ログインしてください。")).toBeVisible();

  // 足す画面は下のタブを隠し、下の「もどる」で戻る。
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "← もどる" }).click();
  await expect(page.getByRole("heading", { name: "設定" })).toBeVisible();

  await nav.getByRole("link", { name: /ゆめ/ }).click();
  await expect(page.getByRole("link", { name: "ログインする" })).toBeVisible();

  // ゆめの詳細・直す画面も、未ログインならログインへの案内を出す。
  await page.goto("/item?id=00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("ゆめを見るには、ログインしてください。")).toBeVisible();
  await page.goto("/edit?id=00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("ゆめを直すには、ログインしてください。")).toBeVisible();

  // 古い書き出しのパスは、設定 › データ(/settings/data)へ移す(#538)。
  await page.goto("/settings/export");
  await expect(page).toHaveURL(/\/settings\/data$/);
  await expect(page.getByRole("heading", { name: "データ" })).toBeVisible();

  expect(await violations()).toEqual([]);
  expect(pageErrors).toEqual([]);
});
