import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as null | { user: { email: string } }, pending: 0 }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: state.session, loading: false }) }));
vi.mock("@/lib/db/queries", () => ({ usePendingSyncCount: () => state.pending }));

const { LoginStatus } = await import("./LoginStatus");

afterEach(() => {
  cleanup();
  state.session = null;
  state.pending = 0;
});

describe("LoginStatus(記録の画面のヘッダー。#532)", () => {
  it("ログイン中は、メールアドレスと未同期の件数を出し、ログアウトのボタンは出さない", () => {
    state.session = { user: { email: "a@example.com" } };
    state.pending = 2;
    render(<LoginStatus />);
    expect(screen.getByText("a@example.com")).toBeTruthy();
    expect(screen.getByText("未同期2件")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ログアウト" })).toBeNull();
  });

  it("未ログインなら、ログインへの入口を出す", () => {
    render(<LoginStatus />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/login");
  });
});
