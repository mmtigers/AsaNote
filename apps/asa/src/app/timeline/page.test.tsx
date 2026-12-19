// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalRecord } from "@/lib/db/localDb";

const mocks = vi.hoisted(() => ({ useRecordsTimeline: vi.fn() }));

vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: null, loading: false }) }));
vi.mock("@/lib/db/queries", () => ({ useRecordsTimeline: mocks.useRecordsTimeline }));
vi.mock("@/lib/db/children", () => ({ useChildren: () => [] }));
vi.mock("@/lib/db/records", () => ({ deleteRecord: vi.fn() }));
vi.mock("@note/core/family/db/groups", () => ({ useGroupMembers: () => [], buildMemberEmailMap: () => new Map() }));
vi.mock("@note/core/family/db/childAvatars", () => ({ useChildAvatarUrls: () => new Map() }));
vi.mock("@note/core/childRecord/useRecordFeedback", () => ({
  useRecordFeedback: () => ({ reads: [], comments: [], markRead: vi.fn(), saveComment: vi.fn(), deleteComment: vi.fn() }),
}));
vi.mock("@note/core/childRecord/components/RecordFeedback", () => ({
  RecordFeedback: ({ children }: { children: ReactNode }) => <>{children}</>,
  RecordFeedbackActions: () => null,
  RecordFeedbackBody: () => null,
}));
vi.mock("@note/core/platform/components/UndoableDelete", () => ({
  useUndoableDelete: () => ({ hidden: new Set<string>(), remove: vi.fn() }),
}));

import TimelinePage from "./page";

function record(overrides: Partial<LocalRecord>): LocalRecord {
  return {
    id: "r1",
    recordDate: "2026-12-18",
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
    createdAt: "2026-12-18T00:00:00.000Z",
    updatedAt: "2026-12-18T00:00:00.000Z",
    syncStatus: "pending",
    ...overrides,
  };
}

beforeEach(() => mocks.useRecordsTimeline.mockReset());
afterEach(() => cleanup());

describe("これまでの記録のカードの出発時刻(#560)", () => {
  it("出発時刻を入れた記録には「◯◯出発」のチップを、起床のチップの後に出す", () => {
    mocks.useRecordsTimeline.mockReturnValue([record({ wakeTime: "06:30", departTime: "08:15" })]);
    render(<TimelinePage />);
    const depart = screen.getByText("8時過ぎ出発");
    const wake = screen.getByText(/起床$/);
    expect(wake.compareDocumentPosition(depart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("起床・タグが無く、出発時刻だけある記録でもチップを出す", () => {
    mocks.useRecordsTimeline.mockReturnValue([record({ departTime: "07:59" })]);
    render(<TimelinePage />);
    expect(screen.getByText("8時より前出発")).toBeTruthy();
  });

  it("出発時刻が未入力の記録には出さない", () => {
    mocks.useRecordsTimeline.mockReturnValue([record({ wakeTime: "06:30" })]);
    render(<TimelinePage />);
    expect(screen.queryByText(/出発$/)).toBeNull();
  });
});
