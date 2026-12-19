import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useSessionValue } from "./sessionState";

type Order = "newest" | "oldest";
const isOrder = (v: string): v is Order => v === "newest" || v === "oldest";

function OrderPicker() {
  const [stored, setOrder] = useSessionValue("test:order", isOrder);
  const order = stored ?? "newest";
  return (
    <>
      <p>{order}</p>
      <button type="button" onClick={() => setOrder("oldest")}>
        古い順
      </button>
      <button type="button" onClick={() => setOrder(null)}>
        戻す
      </button>
    </>
  );
}

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("useSessionValue(#550)", () => {
  it("選んだ条件は、画面を作り直しても(詳細から戻ったとき)残る", () => {
    const first = render(<OrderPicker />);
    expect(screen.getByText("newest")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "古い順" }).click());
    expect(screen.getByText("oldest")).toBeTruthy();
    first.unmount();

    render(<OrderPicker />);
    expect(screen.getByText("oldest")).toBeTruthy();
  });

  it("null で初期値に戻し、覚えた値も消す", () => {
    render(<OrderPicker />);
    act(() => screen.getByRole("button", { name: "古い順" }).click());
    act(() => screen.getByRole("button", { name: "戻す" }).click());
    expect(screen.getByText("newest")).toBeTruthy();
    expect(window.sessionStorage.getItem("test:order")).toBeNull();
  });

  it("正しくない値が残っていたら、初期値で出す", () => {
    window.sessionStorage.setItem("test:order", "random");
    render(<OrderPicker />);
    expect(screen.getByText("newest")).toBeTruthy();
  });

  it("sessionStorage が使えなくても、初期値で出て、選んだ条件はこのページを開いている間は覚える", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    render(<OrderPicker />);
    expect(screen.getByText("newest")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "古い順" }).click());
    expect(screen.getByText("oldest")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "戻す" }).click());
    expect(screen.getByText("newest")).toBeTruthy();
    spy.mockRestore();
    vi.restoreAllMocks();
  });
});
