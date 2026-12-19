import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GroupAdmin } from "../../group/useGroupAdmin";
import { GroupMemberSections, memberLabel } from "./GroupMemberSections";

afterEach(cleanup);

const members = [
  { user_id: "me", email: "me@example.com" },
  { user_id: "partner", email: "partner@example.com" },
];

function adminWith(list: typeof members): GroupAdmin {
  return {
    members: list,
    invite: null,
    issuingInvite: false,
    shareCopied: false,
    leaving: false,
    pendingLeave: false,
    issueInvite: vi.fn(),
    shareInvite: vi.fn(),
    requestLeave: vi.fn(),
    cancelLeave: vi.fn(),
    confirmLeave: vi.fn(),
  } as unknown as GroupAdmin;
}

describe("家族のメンバー一覧の名前(#545)", () => {
  it("呼び名がある人は呼び名で、無い人だけメールアドレスで出す", () => {
    render(<GroupMemberSections admin={adminWith(members)} currentUserId="me" displayNames={new Map([["partner", "パパ"]])} />);
    expect(screen.getByText("パパ")).toBeTruthy();
    expect(screen.queryByText("partner@example.com")).toBeNull();
    expect(screen.getByText("me@example.com")).toBeTruthy();
  });

  it("呼び名を渡さなければ、これまでどおりメールアドレスで出す", () => {
    render(<GroupMemberSections admin={adminWith(members)} currentUserId="me" />);
    expect(screen.getByText("partner@example.com")).toBeTruthy();
  });

  it("空白だけの呼び名・メールの無い人は、メール・「メンバー」で出す", () => {
    expect(memberLabel({ user_id: "a", email: "a@example.com" }, new Map([["a", "  "]]))).toBe("a@example.com");
    expect(memberLabel({ user_id: "b", email: null })).toBe("メンバー");
  });
});
