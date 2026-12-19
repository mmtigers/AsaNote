import { act, cleanup, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decideDayRollover, useDateFollowingToday, useOnDayChange, useSelectedDateRollover } from "./useDayRollover";
import { useToday } from "./useToday";

// #551: あさ・よるで、開いたまま日付が変わったときの選択中の日付・期間の終わりの動き。
// 偽のタイマー(Date も含む)で、ローカル時刻の 0 時をまたがせる。

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ONE_MINUTE = 60_000;

describe("decideDayRollover", () => {
  it("今日を見ていて入力していなければ、今日へ移す", () => {
    expect(decideDayRollover({ selectedDate: "2026-12-19", previousToday: "2026-12-19", editing: false })).toBe("follow");
  });
  it("今日を見ていて入力途中なら、聞く", () => {
    expect(decideDayRollover({ selectedDate: "2026-12-19", previousToday: "2026-12-19", editing: true })).toBe("ask");
  });
  it("前の今日と違う日(過去の日)を選んでいたら、動かさない", () => {
    expect(decideDayRollover({ selectedDate: "2026-12-10", previousToday: "2026-12-19", editing: false })).toBe("keep");
    expect(decideDayRollover({ selectedDate: "2026-12-10", previousToday: "2026-12-19", editing: true })).toBe("keep");
    expect(decideDayRollover({ selectedDate: null, previousToday: "2026-12-19", editing: false })).toBe("keep");
  });
});

describe("useOnDayChange", () => {
  it("初めは呼ばず、0 時をまたいだときに前の今日と新しい今日で呼ぶ", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
    const onChange = vi.fn();
    renderHook(() => useOnDayChange(useToday(), onChange));
    expect(onChange).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(ONE_MINUTE));
    expect(onChange).toHaveBeenCalledWith("2026-12-19", "2026-12-20");
  });
});

describe("useDateFollowingToday", () => {
  it("手で変えていなければ、日付が変わると今日へ合わせる", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
    const { result } = renderHook(() => useDateFollowingToday(useToday()));
    expect(result.current[0]).toBe("2026-12-19");

    act(() => vi.advanceTimersByTime(ONE_MINUTE));
    expect(result.current[0]).toBe("2026-12-20");
  });

  it("手で別の日に変えていたら、そのままにする", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
    const { result } = renderHook(() => useDateFollowingToday(useToday()));
    act(() => result.current[1]("2026-12-01"));

    act(() => vi.advanceTimersByTime(ONE_MINUTE));
    expect(result.current[0]).toBe("2026-12-01");
  });
});

// ホーム画面の形をまねる: 選択中の日付を state に持ち、onFollow で動かす。
function useHome(initialEditing: boolean, isSavedRecord?: (d: string) => Promise<boolean>, initialDate?: string) {
  const [selected, setSelected] = useState(initialDate ?? "2026-12-19");
  const [editing, setEditing] = useState(initialEditing);
  const rollover = useSelectedDateRollover({ selectedDate: selected, editing, onFollow: setSelected, isSavedRecord });
  return { selected, setSelected, editing, setEditing, ...rollover };
}

describe("useSelectedDateRollover", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
  });

  it("入力していなければ、0 時をまたぐと選択中の日付が今日になり、今日を未来日扱いしない", () => {
    const { result } = renderHook(() => useHome(false));
    expect(result.current.today).toBe("2026-12-19");

    act(() => vi.advanceTimersByTime(ONE_MINUTE));
    expect(result.current.today).toBe("2026-12-20");
    expect(result.current.selected).toBe("2026-12-20");
    expect(result.current.askToday).toBeNull();
  });

  it("翌朝アプリに戻った(visibilitychange)ときも、選択中の日付が今日になる", () => {
    const { result } = renderHook(() => useHome(false));
    vi.setSystemTime(new Date(2026, 11, 20, 7, 0, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.selected).toBe("2026-12-20");
  });

  it("入力途中なら日付は動かさず、今日へ移すかを聞く", async () => {
    const { result } = renderHook(() => useHome(true));
    await act(async () => {
      vi.advanceTimersByTime(ONE_MINUTE);
    });
    expect(result.current.selected).toBe("2026-12-19");
    expect(result.current.askToday).toBe("2026-12-20");

    act(() => result.current.dismissAsk());
    expect(result.current.askToday).toBeNull();
  });

  it("保存済みのその日の記録を直しているときは聞かない", async () => {
    const isSaved = vi.fn(async () => true);
    const { result } = renderHook(() => useHome(true, isSaved));
    await act(async () => {
      vi.advanceTimersByTime(ONE_MINUTE);
    });
    expect(isSaved).toHaveBeenCalledWith("2026-12-19");
    expect(result.current.selected).toBe("2026-12-19");
    expect(result.current.askToday).toBeNull();
  });

  it("入力をやめたら、聞くのをやめる", async () => {
    const { result } = renderHook(() => useHome(true));
    await act(async () => {
      vi.advanceTimersByTime(ONE_MINUTE);
    });
    expect(result.current.askToday).toBe("2026-12-20");
    act(() => result.current.setEditing(false));
    expect(result.current.askToday).toBeNull();
  });

  it("過去の日を選んでいたら、日付が変わっても動かさない", async () => {
    const { result } = renderHook(() => useHome(false, undefined, "2026-12-10"));
    await act(async () => {
      vi.advanceTimersByTime(ONE_MINUTE);
    });
    expect(result.current.today).toBe("2026-12-20");
    expect(result.current.selected).toBe("2026-12-10");
    expect(result.current.askToday).toBeNull();
  });
});
