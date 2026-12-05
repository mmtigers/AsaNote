// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIAISON_SETTINGS, type LiaisonMemo } from "@note/core/childRecord/liaisonMemo";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useChildren: vi.fn(),
  fetchLiaisonSettings: vi.fn(),
  fetchLiaisonMemos: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: mocks.useAuth }));
vi.mock("@/lib/db/children", () => ({ useChildren: mocks.useChildren }));
vi.mock("@note/core/childRecord/db/liaisonMemos", () => ({
  fetchLiaisonSettings: mocks.fetchLiaisonSettings,
  fetchLiaisonMemos: mocks.fetchLiaisonMemos,
}));

import { LiaisonMemoNotice } from "./LiaisonMemoNotice";

// 2026-11-12(木)の昼。
const NOW = new Date("2026-11-12T03:00:00Z");
const memo = (over: Partial<LiaisonMemo> = {}): LiaisonMemo => ({
  id: "m1",
  childId: "c1",
  dueDate: "2026-11-12",
  status: "generated",
  error: null,
  draftText: "落ち着いて過ごせました。",
  editedText: null,
  contactDraftText: null,
  contactEditedText: null,
  finalText: null,
  sentAt: null,
  sentBy: null,
  regenerateCount: 0,
  asaFrom: "2026-11-06",
  asaTo: "2026-11-12",
  yoruFrom: "2026-11-05",
  yoruTo: "2026-11-11",
  ...over,
});

describe("LiaisonMemoNotice(あさノートのホーム。#296)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    window.localStorage.clear();
    mocks.useAuth.mockReturnValue({ session: { user: { id: "uA" } } });
    mocks.useChildren.mockReturnValue([{ id: "c1", name: "ともや", created_by: "uA", created_at: "" }]);
    mocks.fetchLiaisonMemos.mockResolvedValue([]);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("オンにしている子どもがいなければ、何も出さない", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", { childId: "c1", ...DEFAULT_LIAISON_SETTINGS, enabled: false }]]));
    const { container } = render(<LiaisonMemoNotice />);
    await vi.waitFor(() => expect(mocks.fetchLiaisonSettings).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("今週の下書きができていれば、/memo へのお知らせを出す", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", { childId: "c1", ...DEFAULT_LIAISON_SETTINGS, enabled: true, consentedBy: "uA", consentedAt: "2026-11-01T00:00:00Z" }]]));
    mocks.fetchLiaisonMemos.mockResolvedValue([memo()]);
    render(<LiaisonMemoNotice />);

    // リンクに role="status" を付けているので、役割ではなく文言から探す。
    const text = await screen.findByText(/今週の連絡メモの下書きができました/);
    expect(text.closest("a")?.getAttribute("href")).toBe("/memo");
  });

  it("家族がオンにしたときの案内には、設定画面へのリンクを出さない", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", { childId: "c1", ...DEFAULT_LIAISON_SETTINGS, enabled: true, consentedBy: "uB", consentedAt: "2026-11-01T00:00:00Z" }]]));
    render(<LiaisonMemoNotice />);

    expect(await screen.findByText(/連絡メモの下書きをオンにしました/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /設定/ })).toBeNull();
    expect(screen.getByRole("button", { name: "わかりました" })).toBeTruthy();
  });
});
