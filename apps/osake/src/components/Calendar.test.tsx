import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Cups } from "@/lib/kinds";
import type { MonthStats } from "@/lib/stats";
import { Calendar } from "./Calendar";

afterEach(cleanup);

const stats: MonthStats = {
  days: new Map<string, Cups>([
    ["2026-12-03", 1],
    ["2026-12-10", 2],
    ["2026-12-18", 3],
  ]),
  dayCount: 3,
  cupsApprox: 7.5,
};

describe("Calendar(飲んだ日)", () => {
  it("塗りの濃さだけでなく、日付の読み上げ名と title に量を入れ、下に凡例を出す(#528)", () => {
    render(<Calendar month="2026-12" stats={stats} selectedDay={null} marked={null} canGoForward={false} onMonth={vi.fn()} onDay={vi.fn()} />);
    expect(screen.getByRole("button", { name: "12月3日 1杯" }).getAttribute("title")).toBe("1杯");
    expect(screen.getByRole("button", { name: "12月10日 2〜3杯" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "12月18日 たくさん" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "塗りの見かた" }).textContent).toBe("1杯2〜3杯たくさん");
  });

  it("月送りと飲んだ日の押せる範囲が 44px 以上で、飲んだ日は太字と下線でも分かる(#651)", () => {
    render(<Calendar month="2026-12" stats={stats} selectedDay={null} marked={null} canGoForward onMonth={vi.fn()} onDay={vi.fn()} />);
    for (const name of ["前の月", "次の月"]) {
      const cls = screen.getByRole("button", { name }).className;
      expect(cls).toContain("h-11");
      expect(cls).toContain("w-11");
    }
    const day = screen.getByRole("button", { name: "12月3日 1杯" });
    expect(day.className).toContain("h-11");
    expect(day.className).toContain("font-bold");
    expect(day.className).toContain("underline");
    expect(day.className).toContain("text-[13px]");
  });
});
