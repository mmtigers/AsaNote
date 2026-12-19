// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalRecord } from "@/lib/db/localDb";

const mocks = vi.hoisted(() => ({ useRecordsTimeline: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: null, loading: false }) }));
vi.mock("@/lib/db/queries", () => ({ useRecordsTimeline: mocks.useRecordsTimeline }));
vi.mock("@/lib/db/children", () => ({ useChildren: () => [] }));
vi.mock("@note/core/family/db/groups", () => ({ useGroupMembers: () => [] }));
vi.mock("@note/core/family/db/childAvatars", () => ({ useChildAvatarUrls: () => new Map() }));
vi.mock("@note/core/platform/useToday", () => ({ useToday: () => "2026-12-19" }));

import ExportPage from "./page";

function record(recordDate: string): LocalRecord {
  return {
    id: `r-${recordDate}`,
    recordDate,
    outcome: "smooth",
    wakeTime: null,
    wakeTags: [],
    triggerTags: [],
    reasonTags: [],
    responseTags: [],
    departTime: null,
    companion: null,
    handoff: null,
    memo: null,
    userId: null,
    createdAt: `${recordDate}T00:00:00.000Z`,
    updatedAt: `${recordDate}T00:00:00.000Z`,
    syncStatus: "pending",
  };
}

beforeEach(() => mocks.useRecordsTimeline.mockReturnValue([record("2026-12-18"), record("2026-12-10"), record("2026-10-01")]));
afterEach(() => cleanup());

describe("エクスポート(#556)", () => {
  it("対象の件数を出し、期間を変えると件数も変わる", () => {
    render(<ExportPage />);
    expect(screen.getByText("対象: 2件")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("開始日"), { target: { value: "2026-12-15" } });
    expect(screen.getByText("対象: 1件")).toBeTruthy();
  });

  it("日付の入力を消しても、期間は前の値のまま", () => {
    render(<ExportPage />);
    const start = screen.getByLabelText("開始日") as HTMLInputElement;
    fireEvent.change(start, { target: { value: "" } });
    expect(start.value).toBe("2026-11-19");
    expect(screen.getByText("対象: 2件")).toBeTruthy();
  });

  it("読み込み中は「記録がありません」を出さない", () => {
    mocks.useRecordsTimeline.mockReturnValue(undefined);
    render(<ExportPage />);
    expect(screen.queryByText("この期間の記録がありません。")).toBeNull();
    expect(screen.getByText("対象: 読み込み中…")).toBeTruthy();
  });

  it("読み込んで記録が無ければ「記録がありません」を出す", () => {
    mocks.useRecordsTimeline.mockReturnValue([]);
    render(<ExportPage />);
    expect(screen.getByText("この期間の記録がありません。")).toBeTruthy();
    expect(screen.getByText("対象: 0件")).toBeTruthy();
  });
});
