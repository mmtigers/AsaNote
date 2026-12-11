import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/auth/clearThisDevice", () => ({ clearThisDevice: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ auth: { signOut: vi.fn() }, functions: { invoke: vi.fn() } }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import AccountSettingsPage from "./page";

afterEach(cleanup);

describe("設定 › アカウント(Y61・Y62)", () => {
  it("ログアウトと退会の欄を出し、ゆめノートの実際の扱い(コメントは元メンバーとして残る)を伝える", () => {
    render(<AccountSettingsPage />);
    expect(screen.getByRole("button", { name: "ログアウトする" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText(/「元メンバー」として残ります/)).toBeTruthy();
    expect(screen.getByText(/家族に引き継がれ、残ります/)).toBeTruthy();
    expect(screen.queryByText(/パートナーの画面からも見えなくなります/)).toBeNull();
    expect(screen.getByRole("link", { name: "書き出し" }).getAttribute("href")).toBe("/settings/export");
  });
});
