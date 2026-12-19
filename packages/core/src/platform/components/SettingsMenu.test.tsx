// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsMenu, SettingsPage } from "./SettingsMenu";

afterEach(cleanup);

describe("SettingsMenu", () => {
  it("渡したカテゴリを、見出しと説明つきのリンクとして並べる", () => {
    render(
      <SettingsMenu
        items={[
          { href: "/settings/family", icon: "👨‍👩‍👧", title: "家族", description: "グループ・招待" },
          { href: "/export", icon: "💾", title: "データ", description: "書き出し(PDF・CSV)" },
        ]}
      />
    );
    expect(screen.getByRole("heading", { name: "設定" })).toBeTruthy();
    const family = screen.getByRole("link", { name: /家族/ });
    expect(family.getAttribute("href")).toBe("/settings/family");
    expect(family.textContent).toContain("グループ・招待");
    expect(screen.getByRole("link", { name: /データ/ }).getAttribute("href")).toBe("/export");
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
