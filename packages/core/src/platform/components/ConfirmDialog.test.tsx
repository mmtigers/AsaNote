import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, type ConfirmDialogProps } from "./ConfirmDialog";

const base: Omit<ConfirmDialogProps, "open" | "onConfirm" | "onCancel"> = {
  title: "記録を削除しますか",
  message: "この記録を削除します。元に戻せません。",
  confirmLabel: "削除する",
  tone: "danger",
};

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        削除
      </button>
      <ConfirmDialog {...base} open={open} onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
    </>
  );
}

describe("ConfirmDialog", () => {
  afterEach(cleanup);

  it("閉じているときは何も表示しない", () => {
    render(<ConfirmDialog {...base} open={false} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Escapeキーでキャンセルされる", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmDialog {...base} open onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("開いたときは安全側のキャンセルにフォーカスがある", () => {
    render(<ConfirmDialog {...base} open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "キャンセル" }));
  });

  it("閉じた後はEscapeに反応しない", () => {
    const onCancel = vi.fn();
    const { rerender } = render(<ConfirmDialog {...base} open onConfirm={vi.fn()} onCancel={onCancel} />);
    rerender(<ConfirmDialog {...base} open={false} onConfirm={vi.fn()} onCancel={onCancel} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("名前は短い見出し、本文は説明として結ばれる(#526)", () => {
    render(<ConfirmDialog {...base} open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    const dialog = screen.getByRole("alertdialog", { name: "記録を削除しますか" });
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe(base.message);
  });

  it("Tab・Shift+Tab はダイアログの中のボタンだけを行き来する(#526)", () => {
    render(<ConfirmDialog {...base} open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    const cancel = screen.getByRole("button", { name: "キャンセル" });
    const confirm = screen.getByRole("button", { name: "削除する" });
    confirm.focus();
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it.each([
    ["キャンセル", () => fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))],
    ["確定", () => fireEvent.click(screen.getByRole("button", { name: "削除する" }))],
    ["Escape", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
  ])("%s で閉じると、開く前に押したボタンへフォーカスが戻る(#526)", (_name, close) => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "削除" });
    opener.focus();
    fireEvent.click(opener);
    close();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("確定ボタンは tone で危険/通常の見た目を分ける(#526)", () => {
    const { rerender } = render(<ConfirmDialog {...base} open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    const danger = screen.getByRole("button", { name: "削除する" });
    expect(danger.className).toContain("bg-[var(--danger)]");
    expect(danger.className).toContain("text-[var(--danger-ink)]");
    expect(danger.className).not.toContain("bg-red-500");
    rerender(<ConfirmDialog {...base} confirmLabel="ゴミ箱に入れる" tone="primary" open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    const primary = screen.getByRole("button", { name: "ゴミ箱に入れる" });
    expect(primary.className).toContain("bg-[var(--accent-strong)]");
    expect(primary.className).not.toContain("--danger");
  });

  it("size=base では本文とボタンを text-base・高さ 48px 以上にする(おやノート)", () => {
    render(<ConfirmDialog {...base} size="base" open onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(base.message).className).toContain("text-base");
    for (const name of ["キャンセル", "削除する"]) {
      const cls = screen.getByRole("button", { name }).className;
      expect(cls).toContain("text-base");
      expect(cls).toContain("min-h-12");
    }
  });

  it("confirmLabel・tone・title を省くと型エラーになる", () => {
    // @ts-expect-error confirmLabel は必須(既定の「削除する」をやめた)
    const a = <ConfirmDialog open title="t" message="m" tone="danger" onConfirm={vi.fn()} onCancel={vi.fn()} />;
    // @ts-expect-error tone は必須
    const b = <ConfirmDialog open title="t" message="m" confirmLabel="消す" onConfirm={vi.fn()} onCancel={vi.fn()} />;
    // @ts-expect-error title は必須
    const c = <ConfirmDialog open message="m" confirmLabel="消す" tone="danger" onConfirm={vi.fn()} onCancel={vi.fn()} />;
    expect([a, b, c]).toHaveLength(3);
  });
});
