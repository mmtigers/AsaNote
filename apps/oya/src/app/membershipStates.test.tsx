import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MembershipState } from "@/lib/membership";

// 家族の情報(所属)を読み込めなかったときの、記録・閲覧・家族・写真の画面の出し分け(#571)。
// 中身の部品(サーバーに問い合わせるもの)は差し替え、画面が出す案内だけを確かめる。
const { membership } = vi.hoisted(() => ({
  membership: { state: { status: "loading" } as unknown, refresh: (() => Promise.resolve()) as () => Promise<void> },
}));
vi.mock("@/lib/membership", () => ({ useMembership: () => membership }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("date=2026-10-17&user=p1"),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/components/RecordForm", () => ({
  RecordForm: ({ userId, familyId }: { userId: string; familyId: string }) => <p data-testid="record-form">{`${userId}:${familyId}`}</p>,
}));
vi.mock("@/components/RecordViewer", () => ({ RecordViewer: () => <p data-testid="record-viewer" /> }));
vi.mock("@/components/FamilyView", () => ({ FamilyView: () => <p data-testid="family-view" /> }));
vi.mock("@/components/PhotoManager", () => ({ PhotoManager: () => <p data-testid="photo-manager" /> }));
vi.mock("@/components/SignOutButton", () => ({ SignOutButton: () => null }));
vi.mock("@/lib/db/family", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/family")>()),
  fetchFamilyMembers: () => Promise.resolve([]),
}));

import FamilyPage from "./family/page";
import PhotosPage from "./photos/page";
import RecordPage from "./record/page";
import ViewPage from "./view/page";

const NETWORK = new TypeError("Failed to fetch");
const error = (lastKnown: Extract<MembershipState, { status: "error" }>["lastKnown"] = null): MembershipState => ({
  status: "error",
  userId: "u1",
  error: NETWORK,
  lastKnown,
});
const member = (role: "parent" | "admin" | "viewer"): MembershipState => ({
  status: "member",
  userId: "u1",
  member: { userId: "u1", familyId: "f1", role, displayName: "父", joinedAt: "2026-01-01T00:00:00Z" },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-17T03:00:00Z") });
  membership.refresh = vi.fn(() => Promise.resolve());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const pages = [
  ["記録", RecordPage],
  ["閲覧", ViewPage],
  ["家族", FamilyPage],
  ["写真", PhotosPage],
] as const;

describe("所属を読み込めなかったとき(#571)", () => {
  it.each(pages)("%sの画面は「親だけ」「未参加」「管理者だけ」を出さず、読み込めなかったことと「もう一度読み込む」を出す", async (_name, Page) => {
    membership.state = error();
    render(<Page />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/家族の情報を読み込めませんでした/);
    expect(document.body.textContent).not.toMatch(/親\(記録する人\)だけ|まだ家族に参加していません|家族管理者だけ/);
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(membership.refresh).toHaveBeenCalledTimes(1);
  });

  it("記録の画面は、前回この端末で親と読み込めていれば、控えで記録のフォームを出し、完了できないことを伝える", async () => {
    membership.state = error({ userId: "u1", familyId: "f1", role: "parent" });
    render(<RecordPage />);
    expect((await screen.findByTestId("record-form")).textContent).toBe("u1:f1");
    expect(screen.getByRole("alert").textContent).toMatch(/いまは完了できません。途中までの入力はこの端末に残ります/);
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeTruthy();
  });

  it("記録の画面は、控えが親でなければフォームを出さない", async () => {
    membership.state = error({ userId: "u1", familyId: "f1", role: "viewer" });
    render(<RecordPage />);
    await screen.findByRole("alert");
    expect(screen.queryByTestId("record-form")).toBeNull();
  });
});

describe("読み込めたときは、これまでどおり(#571)", () => {
  it("親でない人の記録の画面は「親だけ」と出す", async () => {
    membership.state = member("viewer");
    render(<RecordPage />);
    expect(await screen.findByText(/記録をつけられるのは、親\(記録する人\)だけです/)).toBeTruthy();
  });

  it("家族に参加していない人の家族の画面は「まだ家族に参加していません」と出す", async () => {
    membership.state = { status: "no-family", userId: "u1" };
    render(<FamilyPage />);
    expect(await screen.findByText(/まだ家族に参加していません/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "もう一度読み込む" })).toBeNull();
  });

  it("家族管理者でない人の写真の画面は「家族管理者だけ」と出す", async () => {
    membership.state = member("parent");
    render(<PhotosPage />);
    expect(await screen.findByText(/家族管理者だけができます/)).toBeTruthy();
  });

  it("親は記録のフォームを開ける", async () => {
    membership.state = member("parent");
    render(<RecordPage />);
    expect((await screen.findByTestId("record-form")).textContent).toBe("u1:f1");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
