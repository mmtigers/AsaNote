import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISCARD_CANCEL_LABEL, DISCARD_CONFIRM_LABEL, DISCARD_TITLE, hasUnsavedChanges, requestLeave, useUnsavedChangesGuard } from "./UnsavedChanges";

function Form({ dirty, onLeave }: { dirty: boolean; onLeave: () => void }) {
  const guard = useUnsavedChangesGuard(dirty);
  return (
    <>
      <button type="button" onClick={() => guard.confirmLeave(onLeave)}>
        もどる
      </button>
      {guard.dialog}
    </>
  );
}

afterEach(cleanup);

describe("useUnsavedChangesGuard(#514)", () => {
  it("入力を変えていなければ、確認を出さずに離れる", () => {
    const onLeave = vi.fn();
    render(<Form dirty={false} onLeave={onLeave} />);
    fireEvent.click(screen.getByRole("button", { name: "もどる" }));
    expect(onLeave).toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("入力を変えていたら確認を出す。「入力を続ける」が既定のフォーカスで、離れない", () => {
    const onLeave = vi.fn();
    render(<Form dirty onLeave={onLeave} />);
    fireEvent.click(screen.getByRole("button", { name: "もどる" }));
    const dialog = screen.getByRole("alertdialog", { name: DISCARD_TITLE });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: DISCARD_CANCEL_LABEL }));
    expect(dialog).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: DISCARD_CANCEL_LABEL }));
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("「捨てる」で離れる", () => {
    const onLeave = vi.fn();
    render(<Form dirty onLeave={onLeave} />);
    fireEvent.click(screen.getByRole("button", { name: "もどる" }));
    fireEvent.click(screen.getByRole("button", { name: DISCARD_CONFIRM_LABEL }));
    expect(onLeave).toHaveBeenCalled();
  });

  it("画面の外のリンク(下のタブ)は requestLeave で、入力途中の画面に確認を出させる", () => {
    const leave = vi.fn();
    const { rerender } = render(<Form dirty={false} onLeave={vi.fn()} />);
    expect(hasUnsavedChanges()).toBe(false);
    expect(requestLeave(leave)).toBe(false);

    rerender(<Form dirty onLeave={vi.fn()} />);
    expect(hasUnsavedChanges()).toBe(true);
    let asked = false;
    act(() => {
      asked = requestLeave(leave);
    });
    expect(asked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: DISCARD_CONFIRM_LABEL }));
    expect(leave).toHaveBeenCalled();

    cleanup();
    expect(hasUnsavedChanges()).toBe(false);
  });

  it("入力途中は、再読み込み・タブを閉じるときにブラウザの確認を出す", () => {
    render(<Form dirty onLeave={vi.fn()} />);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});
