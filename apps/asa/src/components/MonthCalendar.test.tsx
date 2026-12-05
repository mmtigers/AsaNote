import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Outcome } from "@/constants/choices";
import { OUTCOME_COLOR_STYLES, OUTCOME_SOFT_STYLES } from "@/constants/outcomeStyles";
import { MonthCalendar } from "./MonthCalendar";

afterEach(cleanup);

// 実体は @note/core/platform/components/MonthCalendar(テストはそちら)。ここでは、このアプリの結果と色が渡されていることだけを確かめる(#357)。
describe("MonthCalendar(このアプリの結果と色)", () => {
  it("結果ごとに、このアプリの OUTCOME_SOFT_STYLES(セル)と OUTCOME_COLOR_STYLES(ドット)が付く", () => {
    const outcomes: Outcome[] = ["smooth", "reluctant", "absent"];
    const statusByDate = new Map<string, Outcome | null>(outcomes.map((o, i) => [`2026-09-${10 + i}`, o]));
    const { container } = render(
      <MonthCalendar year={2026} month={9} todayValue="2026-09-20" statusByDate={statusByDate} onMonthChange={() => {}} />
    );

    outcomes.forEach((outcome, i) => {
      const cell = screen.getByText(String(10 + i)).parentElement as HTMLElement;
      expect(cell.className, outcome).toContain(OUTCOME_SOFT_STYLES[outcome]);
      expect(cell.querySelector("span.h-1")?.className, outcome).toContain(OUTCOME_COLOR_STYLES[outcome]);
    });
    expect(container.querySelectorAll("span.h-1").length).toBeGreaterThanOrEqual(3);
  });
});
