import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as unknown, refreshSession: vi.fn(), getSession: vi.fn() }));

vi.mock("next/link", () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("../auth", () => ({ useAuth: () => ({ session: mocks.session, loading: false }) }));
vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => ({ auth: { refreshSession: mocks.refreshSession, getSession: mocks.getSession } }),
}));

import { OtherNotes } from "./OtherNotes";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  mocks.session = null;
});

describe("OtherNotes", () => {
  it("未ログインなら、引き継ぎなしの普通のリンク", () => {
    render(<OtherNotes current="asa" />);
    fireEvent.click(screen.getByText("よるノート"));
    expect(screen.getByText("よるノート").closest("a")?.getAttribute("href")).toBe("https://yorunote-mm.vercel.app");
  });

  it("ログイン中は、押すと更新したトークンを # に載せて開く", async () => {
    mocks.session = { access_token: "old", refresh_token: "old" };
    mocks.refreshSession.mockResolvedValue({ data: { session: { access_token: "new", refresh_token: "newr" } } });
    const tab = { opener: {}, location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);

    render(<OtherNotes current="asa" />);
    fireEvent.click(screen.getByText("よるノート"));

    await waitFor(() => expect(tab.location.href).toContain("https://yorunote-mm.vercel.app#handoff="));
  });
});
