import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LegalLinks } from "./LegalLinks";
import { ContactView, PrivacyPolicyView, TermsView } from "./LegalPages";
import type { LegalOperator, LegalProfile } from "../legal";

afterEach(cleanup);

const profile: LegalProfile = {
  appName: "テストノート",
  photos: true,
  usageStats: true,
  errorReports: true,
  placeSearch: false,
  selfAccountDeletion: true,
  pushNotifications: false,
  aiLiaisonMemo: false,
  healthInfo: false,
};
const noContact: LegalOperator = { name: "運営テスト", email: null, formUrl: null };
const withContact: LegalOperator = { name: "運営テスト", email: "hello@example.com", formUrl: "https://forms.gle/example" };

describe("LegalLinks", () => {
  it("3つのページへのリンクを出す", () => {
    render(<LegalLinks />);
    expect(screen.getByRole("link", { name: "プライバシーポリシー" }).getAttribute("href")).toBe("/privacy");
    expect(screen.getByRole("link", { name: "利用規約" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "お問い合わせ" }).getAttribute("href")).toBe("/contact");
  });
});

describe("PrivacyPolicyView", () => {
  it("ノートの名前・運営者・写真の扱いを出し、場所の検索は出さない", () => {
    render(<PrivacyPolicyView profile={profile} operator={noContact} />);
    expect(screen.getByRole("heading", { level: 1, name: "プライバシーポリシー" })).toBeTruthy();
    expect(screen.getAllByText(/運営テスト/).length).toBeGreaterThan(0);
    expect(screen.getByText(/写真を含みます/)).toBeTruthy();
    expect(screen.queryByText(/Google Maps Platform/)).toBeNull();
    expect(screen.getByText(/設定画面の「アカウント」から/)).toBeTruthy();
    expect(screen.getByText("今後のサービスやアプリの開発・向上に役立てるため")).toBeTruthy();
    expect(screen.getByText(/最終改定日/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "3. 統計と、加工した情報の利用" })).toBeTruthy();
    expect(screen.getByText(/合併や事業の譲渡など/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "10. このポリシーの変更" })).toBeTruthy();
  });

  it("場所の検索を使うノートでは Google Maps Platform を書き、自分で削除できなければ問い合わせを案内する", () => {
    render(<PrivacyPolicyView profile={{ ...profile, placeSearch: true, selfAccountDeletion: false }} operator={withContact} />);
    expect(screen.getByText(/Google Maps Platform/)).toBeTruthy();
    expect(screen.getByText(/アカウントと記録の削除は、下の問い合わせ先まで/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "hello@example.com" }).getAttribute("href")).toBe("mailto:hello@example.com");
  });
});

describe("PrivacyPolicyView の、ノートごとの外部サービスと情報(#693)", () => {
  it("旗が立っていなければ、Push・AI・健康の情報を書かない", () => {
    render(<PrivacyPolicyView profile={profile} operator={noContact} />);
    expect(screen.queryByText(/Anthropic/)).toBeNull();
    expect(screen.queryByText(/Push 通知のサービス/)).toBeNull();
    expect(screen.queryByText(/通知の宛先/)).toBeNull();
    expect(screen.queryByText(/健康に関する情報/)).toBeNull();
  });

  it("Push 通知と連絡メモを使うノートでは、預かる情報・目的・送り先を書く", () => {
    render(<PrivacyPolicyView profile={{ ...profile, pushNotifications: true, aiLiaisonMemo: true }} operator={noContact} />);
    expect(screen.getByText(/通知の宛先/)).toBeTruthy();
    expect(screen.getByText(/通知でお送りするため/)).toBeTruthy();
    expect(screen.getByText(/Push 通知のサービス/)).toBeTruthy();
    expect(screen.getByText(/連絡メモを使うときの設定/)).toBeTruthy();
    expect(screen.getByText(/連絡メモの下書きを作るため/)).toBeTruthy();
    expect(screen.getByText(/Anthropic/)).toBeTruthy();
  });

  it("健康の情報を記録するノートでは、そのことを書く", () => {
    render(<PrivacyPolicyView profile={{ ...profile, healthInfo: true }} operator={noContact} />);
    expect(screen.getByText(/服薬や体調など、健康に関する情報/)).toBeTruthy();
  });
});

describe("TermsView", () => {
  it("運営者とノートの名前を出す", () => {
    render(<TermsView profile={profile} operator={noContact} />);
    expect(screen.getByRole("heading", { level: 1, name: "利用規約" })).toBeTruthy();
    expect(screen.getAllByText(/テストノート/).length).toBeGreaterThan(0);
  });
});

describe("ContactView", () => {
  it("連絡先が決まっていなければ準備中と出す", () => {
    render(<ContactView profile={profile} operator={noContact} />);
    expect(screen.getByText("問い合わせ先は準備中です。")).toBeTruthy();
  });

  it("メールとフォームの両方を出す", () => {
    render(<ContactView profile={profile} operator={withContact} />);
    expect(screen.getByRole("link", { name: "hello@example.com" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "問い合わせフォーム" }).getAttribute("href")).toBe("https://forms.gle/example");
  });
});
