import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ToastProvider, TOAST_WITH_ACTION_DURATION_MS } from "./Toast";
import { useUndoableDelete } from "./UndoableDelete";

function List({ commit, items = ["a", "b"] }: { commit: (key: string) => Promise<void>; items?: string[] }) {
  const undo = useUndoableDelete<string>();
  return (
    <ul>
      {items
        .filter((k) => !undo.hidden.has(k))
        .map((k) => (
          <li key={k}>
            {k}
            <button type="button" onClick={() => undo.remove({ key: k, message: `${k}を消しました`, commit: () => commit(k) })}>
              消す{k}
            </button>
          </li>
        ))}
    </ul>
  );
}

function Toggle({ commit }: { commit: (key: string) => Promise<void> }) {
  const [shown, setShown] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setShown(false)}>
        離れる
      </button>
      {shown && <List commit={commit} />}
    </>
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useUndoableDelete(#517)", () => {
  it("消すとすぐ画面から消え、トーストが消えたら確定する", async () => {
    const commit = vi.fn(() => Promise.resolve());
    render(
      <ToastProvider>
        <List commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    expect(screen.queryByText("a")).toBeNull();
    expect(screen.getByText("aを消しました")).toBeTruthy();
    expect(commit).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(TOAST_WITH_ACTION_DURATION_MS);
    });
    expect(commit).toHaveBeenCalledWith("a");
  });

  it("「元に戻す」を押すと元に戻り、確定しない", async () => {
    const commit = vi.fn(() => Promise.resolve());
    render(
      <ToastProvider>
        <List commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(screen.getByText("a")).toBeTruthy();
    expect(screen.getByText("元に戻しました")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(TOAST_WITH_ACTION_DURATION_MS * 2);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("続けて別のものを消すと、前の削除はその時点で確定する", async () => {
    const commit = vi.fn(() => Promise.resolve());
    render(
      <ToastProvider>
        <List commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "消すb" }));
    });
    expect(commit).toHaveBeenCalledWith("a");
    expect(commit).not.toHaveBeenCalledWith("b");
  });

  it("画面を離れたら、その時点で確定し、押せなくなった「元に戻す」を閉じる", async () => {
    const commit = vi.fn(() => Promise.resolve());
    render(
      <ToastProvider>
        <Toggle commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "離れる" }));
    });
    expect(commit).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();
  });

  it("アプリを裏へ回したら、その時点で確定する", async () => {
    const commit = vi.fn(() => Promise.resolve());
    render(
      <ToastProvider>
        <List commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(commit).toHaveBeenCalledWith("a");
  });

  it("確定に失敗したら、画面に戻す", async () => {
    const commit = vi.fn(() => Promise.reject(new Error("offline")));
    render(
      <ToastProvider>
        <List commit={commit} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "消すa" }));
    await act(async () => {
      vi.advanceTimersByTime(TOAST_WITH_ACTION_DURATION_MS);
    });
    expect(screen.getByText("a")).toBeTruthy();
  });
});
