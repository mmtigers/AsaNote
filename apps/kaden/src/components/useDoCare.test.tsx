import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { startState, type KadenState } from "@/lib/state";
import { ShellContext, type ShellApi } from "./shellContext";
import { useDoCare } from "./useDoCare";

// お手入れの「やった」のあとの知らせに「取り消す」を出し、押すと足した記録だけを消す(#590)。
const box = vi.hoisted(() => ({ state: null as KadenState | null }));
vi.mock("@/lib/store", () => ({
  currentState: () => box.state,
  updateState: (fn: (s: KadenState) => KadenState) => {
    box.state = fn(box.state!);
    return box.state;
  },
}));
vi.mock("./parts", () => ({ today: () => new Date(2026, 11, 19, 12) }));

function setup() {
  box.state = startState({ surname: "山田", family: 4, picks: [{ key: "aircon", year: 2018 }] });
  const toast = vi.fn<ShellApi["toast"]>(() => 0);
  const shell = { toast } as unknown as ShellApi;
  const wrapper = ({ children }: { children: ReactNode }) => <ShellContext.Provider value={shell}>{children}</ShellContext.Provider>;
  const { result } = renderHook(() => useDoCare(), { wrapper });
  return { doCare: result.current, toast, empId: box.state.emps[0]!.id };
}

describe("useDoCare", () => {
  it("お手入れを今日の日付で残し、知らせに「取り消す」を付ける", () => {
    const { doCare, toast, empId } = setup();
    doCare(empId, "filter", "フィルター");
    expect(box.state!.events).toHaveLength(1);
    expect(box.state!.events[0]).toMatchObject({ emp: empId, kind: "care", date: "2026-12-19", careKey: "filter" });
    expect(toast).toHaveBeenCalledWith("フィルター、残しました", { action: expect.objectContaining({ label: "取り消す" }) });
  });

  it("「取り消す」を押すと、足した記録だけが消える", () => {
    const { doCare, toast, empId } = setup();
    doCare(empId, "filter", "フィルター");
    doCare(empId, "drain", "排水");
    const firstUndo = toast.mock.calls[0]![1]!.action!.onClick;
    firstUndo();
    expect(box.state!.events.map((e) => e.careKey)).toEqual(["drain"]);
    expect(toast).toHaveBeenLastCalledWith("取り消しました");
    // もう消えているときは、何もしない
    firstUndo();
    expect(box.state!.events).toHaveLength(1);
  });
});
