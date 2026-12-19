import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startState } from "@/lib/state";
import { EventForm } from "./EventForm";
import { ShellContext, type ShellApi } from "./shellContext";

// サーバーが受け付けない日付は、保存の前に理由をつけて止め、入れた内容は残す(#482)。
const store = vi.hoisted(() => ({ updateState: vi.fn(), attachPhoto: vi.fn(), currentState: vi.fn() }));
vi.mock("@/lib/store", () => store);
vi.mock("./parts", () => ({ PhotoThumbs: () => null, today: () => new Date(2026, 11, 19, 12) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setup(kind: "bought" | "care" = "bought") {
  const state = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }] });
  const shell: ShellApi = { openEvent: vi.fn(), openEmpEdit: vi.fn(), openHire: vi.fn(), openHireForBought: vi.fn(), openStart: vi.fn(), close: vi.fn(), toast: vi.fn(), confetti: vi.fn() };
  const onDone = vi.fn();
  render(
    <ShellContext.Provider value={shell}>
      <EventForm state={state} emp={state.emps[0]!} kind={kind} onDone={onDone} />
    </ShellContext.Provider>,
  );
  return { shell, onDone };
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: /を残す$/ }));

describe("EventForm の日付の範囲", () => {
  it("2000年より前の日付は、保存せずに理由を出し、入力を残す", () => {
    const { shell, onDone } = setup();
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "1999-04-01" } });
    fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "古い冷蔵庫" } });
    submit();
    expect(shell.toast).toHaveBeenCalledWith("日付は2000年1月1日〜2100年12月31日の間で入れてください");
    expect(store.updateState).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect((screen.getByLabelText("メモ") as HTMLTextAreaElement).value).toBe("古い冷蔵庫");
  });

  it("2200年より後の保証の期限は、保存せずに理由を出す", () => {
    const { shell } = setup();
    fireEvent.change(screen.getByLabelText("保証の期限"), { target: { value: "2201-01-01" } });
    submit();
    expect(shell.toast).toHaveBeenCalledWith("保証の期限は2000年1月1日〜2200年12月31日の間で入れてください");
    expect(store.updateState).not.toHaveBeenCalled();
  });

  it("入力欄の min / max は、サーバーと同じ範囲", () => {
    setup();
    expect(screen.getByLabelText("日付").getAttribute("min")).toBe("2000-01-01");
    expect(screen.getByLabelText("保証の期限").getAttribute("min")).toBe("2000-01-01");
    expect(screen.getByLabelText("保証の期限").getAttribute("max")).toBe("2200-12-31");
  });

  it("範囲の中なら保存する", async () => {
    const { shell } = setup("care");
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2000-01-01" } });
    submit();
    expect(store.updateState).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(shell.toast).toHaveBeenCalledWith("お手入れしたを残しました"));
  });
});
