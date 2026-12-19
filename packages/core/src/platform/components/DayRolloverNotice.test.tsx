import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayRolloverNotice } from "./DayRolloverNotice";

afterEach(cleanup);

describe("DayRolloverNotice(#551)", () => {
  it("新しい今日の日付を示し、「今日にする」「このまま続ける」を選べる", () => {
    const onMove = vi.fn();
    const onKeep = vi.fn();
    render(<DayRolloverNotice today="2026-12-20" onMoveToToday={onMove} onKeep={onKeep} />);

    expect(screen.getByRole("status").textContent).toContain("日付が変わりました。今日(12月20日)の記録にしますか");
    fireEvent.click(screen.getByRole("button", { name: "今日にする" }));
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "このまま続ける" }));
    expect(onKeep).toHaveBeenCalledTimes(1);
  });
});
