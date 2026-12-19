import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ useHasTodayOwnRecord: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
vi.mock("@/lib/db/queries", () => ({ useHasTodayOwnRecord: mocks.useHasTodayOwnRecord }));
vi.mock("@/lib/db/reminderDismissal", () => ({ useDismissedDate: () => null, dismissReminderForToday: vi.fn() }));

import { RecordReminderNotice } from "./RecordReminderNotice";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-15T13:00:00"));
  mocks.useHasTodayOwnRecord.mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RecordReminderNotice(#558)", () => {
  it("子どもを渡すと、その子で判定し、その子の名前で知らせる", () => {
    render(<RecordReminderNotice child={{ id: "child-b", name: "はな" }} onStartRecording={vi.fn()} />);
    expect(mocks.useHasTodayOwnRecord).toHaveBeenCalledWith("2026-09-15", "me", "child-b");
    expect(screen.getByText("🔔 はなさんの今日の記録がまだのようです")).toBeTruthy();
  });

  it("子どもが1人以下(渡さない)ときは、これまでどおり子どもを見ずに判定する", () => {
    render(<RecordReminderNotice onStartRecording={vi.fn()} />);
    expect(mocks.useHasTodayOwnRecord).toHaveBeenCalledWith("2026-09-15", "me", undefined);
    expect(screen.getByText("🔔 あなたの今日の記録がまだのようです")).toBeTruthy();
  });

  it("その子の今日の記録があれば出さない", () => {
    mocks.useHasTodayOwnRecord.mockReturnValue(true);
    render(<RecordReminderNotice child={{ id: "child-a", name: "たろう" }} onStartRecording={vi.fn()} />);
    expect(screen.queryByText(/記録がまだのようです/)).toBeNull();
  });
});
