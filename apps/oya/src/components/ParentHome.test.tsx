import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { statuses } = vi.hoisted(() => ({
  statuses: { list: [] as { recordDate: string; completedAt: string | null }[], calls: [] as [string, string][] },
}));
vi.mock("@/lib/db/records", () => ({
  fetchOwnRecordStatuses: (_userId: string, from: string, to: string) => {
    statuses.calls.push([from, to]);
    return Promise.resolve(statuses.list.filter((s) => s.recordDate >= from && s.recordDate <= to));
  },
}));

import { ParentHome } from "./ParentHome";
import { addDaysToDate, todayJst } from "@/lib/jst";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-17T03:00:00Z") });
  statuses.list = [];
  statuses.calls = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ParentHome", () => {
  it("今日の記録への入口と、直近7日の状況を出す", async () => {
    const today = todayJst();
    statuses.list = [
      { recordDate: today, completedAt: "t" },
      { recordDate: addDaysToDate(today, -1), completedAt: null },
    ];
    render(<ParentHome userId="u1" />);
    const main = await screen.findByRole("link", { name: /今日の記録を見る・直す/ });
    expect(main.getAttribute("href")).toBe(`/record?date=${today}`);
    expect(screen.getByRole("heading", { name: "この1週間" })).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items[0]!.textContent).toMatch(/今日.*✓ 完了/);
    expect(items[1]!.textContent).toMatch(/途中まで/);
    expect(items[2]!.textContent).toMatch(/未記録/);
    // 今週は「次の週を見る」を出さない。
    expect(screen.queryByRole("button", { name: "次の週を見る →" })).toBeNull();
  });

  it("「前の週を見る」で7日ずつさかのぼり、「次の週を見る」で戻れる(今日の入口は一番上のまま。#578)", async () => {
    statuses.list = [
      { recordDate: "2026-10-17", completedAt: "t" },
      { recordDate: "2026-10-08", completedAt: "t" },
    ];
    render(<ParentHome userId="u1" />);
    await screen.findByRole("link", { name: /今日の記録を見る・直す/ });

    fireEvent.click(screen.getByRole("button", { name: "← 前の週を見る" }));
    expect(screen.getByRole("heading", { name: "10月4日〜10月10日" })).toBeTruthy();
    await vi.waitFor(() => expect(screen.getAllByRole("listitem")[2]!.textContent).toMatch(/✓ 完了/));
    expect(statuses.calls.at(-1)).toEqual(["2026-10-04", "2026-10-10"]);
    const links = screen.getAllByRole("listitem").map((li) => li.querySelector("a")!.getAttribute("href"));
    expect(links[0]).toBe("/record?date=2026-10-10");
    expect(links[6]).toBe("/record?date=2026-10-04");
    // 今日の記録への入口は残る。
    expect(screen.getByRole("link", { name: /今日の記録を見る・直す/ }).getAttribute("href")).toBe("/record?date=2026-10-17");

    fireEvent.click(screen.getByRole("button", { name: "次の週を見る →" }));
    expect(screen.getByRole("heading", { name: "この1週間" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "次の週を見る →" })).toBeNull();
  });

  it("家族に参加した日より前の日は、記録が無ければ出さない(家族側の画面と同じ。#578)", async () => {
    render(<ParentHome userId="u1" joinedAt="2026-10-14T01:00:00Z" />);
    await vi.waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(4));
    fireEvent.click(screen.getByRole("button", { name: "← 前の週を見る" }));
    expect(await screen.findByText("この期間は、家族に参加する前です。")).toBeTruthy();
  });
});
