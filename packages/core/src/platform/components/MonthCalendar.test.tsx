/**
 * Issue #4: 傾向タブでも同じカレンダーを使えるよう、日付選択なし(読み取り専用)の
 * モードを足した。ホーム画面の記録フローと共有しているコンポーネントなので、
 * 「日付を選べる側」の挙動が変わっていないことも併せて固定する。
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MonthCalendar as CoreMonthCalendar, type MonthCalendarProps } from "./MonthCalendar";

// 結果の値と色は、アプリが渡す(#357)。ここでは、テスト用の結果と、見分けやすいクラス名を使う。
type Outcome = "smooth" | "reluctant";
const DOT_STYLES: Record<Outcome, string> = { smooth: "dot-smooth", reluctant: "dot-reluctant" };
const SOFT_STYLES: Record<Outcome, string> = { smooth: "soft-smooth", reluctant: "soft-reluctant" };
function MonthCalendar(props: Omit<MonthCalendarProps<Outcome>, "dotStyles" | "softStyles">) {
  return <CoreMonthCalendar<Outcome> {...props} dotStyles={DOT_STYLES} softStyles={SOFT_STYLES} />;
}

afterEach(() => {
  cleanup();
});

const statusByDate = new Map<string, Outcome | null>([
  ["2026-09-14", "smooth"],
  ["2026-09-15", "reluctant"],
  ["2026-09-16", null],
]);

describe("MonthCalendar(日付を選べるモード)", () => {
  it("日セルがボタンになり、押すとその日付を返す", () => {
    const onSelectDate = vi.fn();
    render(
      <MonthCalendar
        year={2026}
        month={9}
        todayValue="2026-09-14"
        statusByDate={statusByDate}
        onMonthChange={() => {}}
        selectedDate="2026-09-14"
        onSelectDate={onSelectDate}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "13" }));

    expect(onSelectDate).toHaveBeenCalledWith("2026-09-13");
  });

  it("未来日は選べない(押してもonSelectDateを呼ばない)。今日と過去日は選べる(#134)", () => {
    const onSelectDate = vi.fn();
    render(
      <MonthCalendar
        year={2026}
        month={9}
        todayValue="2026-09-14"
        statusByDate={statusByDate}
        onMonthChange={() => {}}
        selectedDate="2026-09-14"
        onSelectDate={onSelectDate}
      />
    );

    const future = screen.getByRole("button", { name: "15" }) as HTMLButtonElement;
    expect(future.disabled).toBe(true);
    fireEvent.click(future);
    expect(onSelectDate).not.toHaveBeenCalled();

    expect((screen.getByRole("button", { name: "14" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "13" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("別の月を見ているときの「今日」で今日の日付に戻す", () => {
    const onSelectDate = vi.fn();
    render(
      <MonthCalendar
        year={2026}
        month={8}
        todayValue="2026-09-14"
        statusByDate={undefined}
        onMonthChange={() => {}}
        selectedDate="2026-08-01"
        onSelectDate={onSelectDate}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "今日" }));

    expect(onSelectDate).toHaveBeenCalledWith("2026-09-14");
  });
});

describe("MonthCalendar(読み取り専用モード)", () => {
  it("日セルをボタンにしない(押しても何も起きないため)", () => {
    render(
      <MonthCalendar
        year={2026}
        month={9}
        todayValue="2026-09-14"
        statusByDate={statusByDate}
        onMonthChange={() => {}}
      />
    );

    expect(screen.queryByRole("button", { name: "15" })).toBeNull();
    // 日付自体は表示されている(色分けの土台)。
    expect(screen.getByText("15")).toBeTruthy();
    // 残るボタンは前月・次月の2つだけ(今月を表示中なので「今月」ボタンは出ない)。
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("別の月を見ているときの「今月」で今月の表示に戻す(日付は選ばない)", () => {
    const onMonthChange = vi.fn();
    render(
      <MonthCalendar
        year={2026}
        month={7}
        todayValue="2026-09-14"
        statusByDate={undefined}
        onMonthChange={onMonthChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "今月" }));

    expect(onMonthChange).toHaveBeenCalledWith(2026, 9);
  });

  it("前の月・次の月へ移動できる", () => {
    const onMonthChange = vi.fn();
    render(
      <MonthCalendar
        year={2026}
        month={1}
        todayValue="2026-01-14"
        statusByDate={undefined}
        onMonthChange={onMonthChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "前の月" }));
    expect(onMonthChange).toHaveBeenCalledWith(2025, 12);

    fireEvent.click(screen.getByRole("button", { name: "次の月" }));
    expect(onMonthChange).toHaveBeenCalledWith(2026, 2);
  });
});

describe("MonthCalendar(結果ごとの色は、アプリから渡されたものを使う。#357)", () => {
  it("記録のある日は、その結果のセルの淡い色とドットの色が付く(記録の無い日は付かない)", () => {
    const { container } = render(
      <MonthCalendar year={2026} month={9} todayValue="2026-09-20" statusByDate={statusByDate} onMonthChange={() => {}} />
    );

    const cell = (day: string) => screen.getByText(day).parentElement as HTMLElement;
    expect(cell("14").className).toContain("soft-smooth");
    expect(cell("15").className).toContain("soft-reluctant");
    expect(cell("16").className).not.toMatch(/soft-/);
    expect(container.querySelectorAll(".dot-smooth")).toHaveLength(1);
    expect(container.querySelectorAll(".dot-reluctant")).toHaveLength(1);
  });
});

describe("MonthCalendar の押せる範囲(#527)", () => {
  it("月送りは 44px 四方、日付のボタンは高さ 44px で、日付の丸は 36px のまま", () => {
    render(
      <MonthCalendar
        year={2026}
        month={9}
        todayValue="2026-09-14"
        statusByDate={statusByDate}
        onMonthChange={() => {}}
        selectedDate="2026-09-14"
        onSelectDate={() => {}}
      />
    );
    for (const name of ["前の月", "次の月"]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("h-11");
      expect(button.className).toContain("w-11");
    }
    const day = screen.getByRole("button", { name: /^13/ });
    expect(day.className).toContain("h-11");
    expect(day.firstElementChild?.className).toContain("h-9");
  });
});
