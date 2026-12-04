import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as { user: { id: string } } | null, loading: false }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => auth }));

import Home from "./page";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  auth.session = null;
  auth.loading = false;
});

describe("ホーム", () => {
  it("名前と、更新履歴への案内を出す", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: /ゆめノート/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /更新しました/ }).getAttribute("href")).toBe("/updates");
  });

  it("未ログインなら、ログインへの案内を出す", () => {
    render(<Home />);
    expect(screen.getByRole("link", { name: "ログインする" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByText(/ただいま準備中です/)).toBeNull();
  });

  it("ログインしていれば、準備中の説明を出す", () => {
    auth.session = { user: { id: "u1" } };
    render(<Home />);
    expect(screen.getByText(/ただいま準備中です/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ログインする" })).toBeNull();
  });

  it("ログインの確認中は、どちらも出さない", () => {
    auth.loading = true;
    render(<Home />);
    expect(screen.queryByText(/ただいま準備中です/)).toBeNull();
    expect(screen.queryByRole("link", { name: "ログインする" })).toBeNull();
  });
});
