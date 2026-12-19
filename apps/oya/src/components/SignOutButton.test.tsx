import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signOut, getSession } = vi.hoisted(() => ({ signOut: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ db: () => ({ auth: { signOut, getSession } }) }));

import { EMPTY_INPUT } from "@/lib/db/records";
import { loadLastMembership, saveLastMembership } from "@/lib/membershipCache";
import { loadDraft, saveDraft } from "@/lib/recordDraft";
import { SignOutButton } from "./SignOutButton";

beforeEach(() => {
  // 既定: ログアウトのあと、この端末のログインは残っていない。
  getSession.mockResolvedValue({ data: { session: null }, error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("SignOutButton", () => {
  it("ログアウトしたら、この端末の下書きを消す(共有の端末で次の人に残さない)", async () => {
    signOut.mockResolvedValue({ error: null });
    saveDraft("u1", "2026-10-17", { ...EMPTY_INPUT, memo: "途中" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await vi.waitFor(() => expect(loadDraft("u1", "2026-10-17")).toBeNull());
  });

  it("ログアウトしたら、前回読み込めた所属の控えも消す(#571)", async () => {
    signOut.mockResolvedValue({ error: null });
    saveLastMembership({ userId: "u1", familyId: "f1", role: "parent" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await vi.waitFor(() => expect(loadLastMembership("u1")).toBeNull());
  });

  it("この端末だけからログアウトする(scope: local。ほかの端末のログインは切らない。#486)", async () => {
    signOut.mockResolvedValue({ error: null });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await vi.waitFor(() => expect(signOut).toHaveBeenCalledWith({ scope: "local" }));
  });

  it("通信できずサーバーの取り消しに失敗しても、この端末のログインが消えていれば、下書きを消す(#486)", async () => {
    signOut.mockResolvedValue({ error: { message: "Failed to fetch" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    saveDraft("u1", "2026-10-17", { ...EMPTY_INPUT, memo: "途中" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await vi.waitFor(() => expect(loadDraft("u1", "2026-10-17")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("この端末のログインが残っている(ログインしたまま)ときは、下書きは消さずに失敗を出す", async () => {
    signOut.mockResolvedValue({ error: { message: "network" } });
    getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } }, error: null });
    saveDraft("u1", "2026-10-17", { ...EMPTY_INPUT, memo: "途中" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await screen.findByRole("alert");
    expect(loadDraft("u1", "2026-10-17")).not.toBeNull();
  });

  it("signOut が例外を投げ、ログインが残っているか確かめられないときも、下書きは消さずに失敗を出す", async () => {
    signOut.mockRejectedValue(new Error("boom"));
    getSession.mockRejectedValue(new Error("unreadable"));
    saveDraft("u1", "2026-10-17", { ...EMPTY_INPUT, memo: "途中" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
    await screen.findByRole("alert");
    expect(loadDraft("u1", "2026-10-17")).not.toBeNull();
  });

  it("押しただけではログアウトせず、確認を出す。やめるとログインしたまま、下書きも残る(#532)", async () => {
    signOut.mockResolvedValue({ error: null });
    saveDraft("u1", "2026-10-17", { ...EMPTY_INPUT, memo: "途中" });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("メールに届く数字でログインし直す");
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
    expect(loadDraft("u1", "2026-10-17")).not.toBeNull();
  });
});
