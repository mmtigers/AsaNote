import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { useAuthMock, fetchMyMembership, rejectWith } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  fetchMyMembership: vi.fn(),
  // 失敗させるときは vi.fn を通さず、素の関数で reject する。vi.fn が reject した Promise を記録すると、
  // 呼び出し側で catch していても、テストの失敗として報告されるため(このテストの実装の都合)。
  rejectWith: { error: null as unknown },
}));
vi.mock("@note/core/platform/auth", () => ({ useAuth: useAuthMock }));
vi.mock("@/lib/db/family", () => ({
  fetchMyMembership: (userId: string) => (rejectWith.error ? Promise.reject(rejectWith.error) : fetchMyMembership(userId)),
}));

import { MembershipProvider, useMembership } from "./membership";
import { loadLastMembership, saveLastMembership } from "./membershipCache";

function Probe() {
  const { state } = useMembership();
  const text =
    state.status === "member"
      ? `member:${state.member.role}`
      : state.status === "error"
        ? `error:${state.lastKnown ? `${state.lastKnown.familyId}:${state.lastKnown.role}` : "none"}`
        : state.status;
  return <p data-testid="state">{text}</p>;
}

function renderWith() {
  render(
    <MembershipProvider>
      <Probe />
    </MembershipProvider>
  );
}

beforeEach(() => {
  fetchMyMembership.mockReset();
  rejectWith.error = null;
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("MembershipProvider", () => {
  it("ログイン状態の確認中は loading", () => {
    useAuthMock.mockReturnValue({ session: null, loading: true });
    renderWith();
    expect(screen.getByTestId("state").textContent).toBe("loading");
  });

  it("未ログインは signed-out(サーバーに問い合わせない)", () => {
    useAuthMock.mockReturnValue({ session: null, loading: false });
    renderWith();
    expect(screen.getByTestId("state").textContent).toBe("signed-out");
    expect(fetchMyMembership).not.toHaveBeenCalled();
  });

  it("家族に属していなければ no-family", async () => {
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    fetchMyMembership.mockResolvedValue(null);
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("no-family"));
    expect(fetchMyMembership).toHaveBeenCalledWith("u1");
  });

  it("所属していれば、役割と一緒に member", async () => {
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    fetchMyMembership.mockResolvedValue({ userId: "u1", familyId: "f1", role: "parent", displayName: "父", joinedAt: "" });
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("member:parent"));
  });

  it("読み込みに失敗したら error", async () => {
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    rejectWith.error = new TypeError("Failed to fetch");
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("error:none"));
  });

  it("読み込めたら所属を端末に控え、次に読み込みに失敗したら、その控えを error と一緒に渡す(#571)", async () => {
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    fetchMyMembership.mockResolvedValue({ userId: "u1", familyId: "f1", role: "parent", displayName: "父", joinedAt: "" });
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("member:parent"));
    expect(loadLastMembership("u1")).toEqual({ userId: "u1", familyId: "f1", role: "parent" });
    cleanup();

    rejectWith.error = new TypeError("Failed to fetch");
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("error:f1:parent"));
  });

  it("家族に属していないと分かったら、控えを消す(#571)", async () => {
    saveLastMembership({ userId: "u1", familyId: "f1", role: "parent" });
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    fetchMyMembership.mockResolvedValue(null);
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("no-family"));
    expect(loadLastMembership("u1")).toBeNull();
  });

  it("ほかの人の控えは使わない(共有の端末。#571)", async () => {
    saveLastMembership({ userId: "u2", familyId: "f2", role: "parent" });
    useAuthMock.mockReturnValue({ session: { user: { id: "u1" } }, loading: false });
    rejectWith.error = new TypeError("Failed to fetch");
    renderWith();
    await vi.waitFor(() => expect(screen.getByTestId("state").textContent).toBe("error:none"));
  });
});
