// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { orderSettingsItems, SettingsMenu, SettingsPage, settingsDataItem, settingsHelpItem } from "./SettingsMenu";

afterEach(cleanup);

describe("SettingsMenu", () => {
  it("渡したカテゴリを、見出しと説明つきのリンクとして並べる", () => {
    render(
      <SettingsMenu
        items={[
          { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
          settingsDataItem("書き出し(PDF・CSV)"),
        ]}
      />
    );
    expect(screen.getByRole("heading", { name: "設定" })).toBeTruthy();
    const family = screen.getByRole("link", { name: /家族/ });
    expect(family.getAttribute("href")).toBe("/settings/family");
    expect(family.textContent).toContain("グループ・招待");
    const data = screen.getByRole("link", { name: /データ/ });
    expect(data.getAttribute("href")).toBe("/settings/data");
    expect(data.textContent).toContain("💾");
  });

  it("渡した順にかかわらず、共通のカードは共通の順に並べ、そのノートだけのカードは「通知」と「データ」の間に置く(#538)", () => {
    render(
      <SettingsMenu
        items={[
          { href: "/settings/me", icon: "🏠", title: "うちのこと", description: "" },
          { href: "/updates", icon: "🆕", title: "更新履歴", description: "" },
          { href: "/settings/apps", icon: "📚", title: "ほかのノート", description: "" },
          settingsDataItem("書き出し"),
          settingsHelpItem(),
          { href: "/settings/company", icon: "🏢", title: "うちの会社をのぞく", description: "" },
          { href: "/settings/account", icon: "👤", title: "アカウント", description: "" },
          { href: "/settings/trash", icon: "🗑️", title: "ゴミ箱", description: "" },
          { href: "/settings/notifications", icon: "🔔", title: "通知", description: "" },
          { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "" },
          { href: "/settings/children", icon: "🧒", title: "お子さま", description: "" },
        ]}
      />
    );
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/settings/family",
      "/settings/children",
      "/settings/me",
      "/settings/notifications",
      "/settings/company",
      "/settings/trash",
      "/settings/data",
      "/settings/help",
      "/settings/account",
      "/settings/apps",
      "/updates",
      // カードの下に、このノートについての3つのページ(#676)。
      "/privacy",
      "/terms",
      "/contact",
    ]);
    expect(screen.getByRole("heading", { level: 2, name: "このノートについて" })).toBeTruthy();
  });
});

describe("orderSettingsItems", () => {
  it("並べ替えても、渡した配列は変えない", () => {
    const items = [
      { href: "/updates", icon: "🆕", title: "更新履歴", description: "" },
      { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "" },
    ] as const;
    expect(orderSettingsItems(items).map((i) => i.href)).toEqual(["/settings/family", "/updates"]);
    expect(items[0].href).toBe("/updates");
  });
});

describe("SettingsPage", () => {
  it("「← もどる」で設定の一覧へ戻れる(BackHeader と同じ形。#537)", () => {
    render(<SettingsPage title="通知" requireLogin={false} signedIn={false} loading={false} />);
    expect(screen.getByRole("link", { name: "← もどる" }).getAttribute("href")).toBe("/settings");
    expect(screen.getByRole("heading", { name: "通知" })).toBeTruthy();
  });

  it("ログインが要る画面で未ログインなら、中身の代わりにログインへの導線を出す", () => {
    render(
      <SettingsPage title="家族" requireLogin signedIn={false} loading={false}>
        <p>中身</p>
      </SettingsPage>
    );
    expect(screen.getByRole("link", { name: "ログインする" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByText("中身")).toBeNull();
  });

  it("読み込み中はスケルトンを出し、中身もログインの導線も出さない", () => {
    render(
      <SettingsPage title="家族" requireLogin signedIn={false} loading>
        <p>中身</p>
      </SettingsPage>
    );
    expect(screen.getByTestId("settings-loading")).toBeTruthy();
    expect(screen.queryByText("中身")).toBeNull();
    expect(screen.queryByRole("link", { name: "ログインする" })).toBeNull();
  });

  it("ログイン済み(またはログイン不要)なら中身を出す", () => {
    render(
      <SettingsPage title="家族" requireLogin signedIn loading={false}>
        <p>中身</p>
      </SettingsPage>
    );
    expect(screen.getByText("中身")).toBeTruthy();
  });
});
