import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomSheet, Dialog } from "./Dialog";

function Harness({ onClose = () => {}, withInput = false }: { onClose?: () => void; withInput?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        開く
      </button>
      <a href="#behind">背面のリンク</a>
      <BottomSheet
        open={open}
        title="項目の詳細"
        showTitle
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        {withInput && <input aria-label="題名" autoFocus />}
        <button type="button">一つ目</button>
        <button type="button" onClick={() => setOpen(false)}>
          とじる
        </button>
      </BottomSheet>
    </div>
  );
}

const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

describe("Dialog / BottomSheet(#525)", () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
  });

  it("閉じているときは何も描画しない", () => {
    render(
      <Dialog open={false} onClose={vi.fn()} label="x">
        中身
      </Dialog>
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("開くとシートそのものにフォーカスが移り(名前=見出しが読まれる)、Tab で中の最初の操作へ進む", () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "項目の詳細" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "とじる" }));
  });

  it("initialFocusRef・data-autofocus があればそこへ移す", () => {
    render(
      <Dialog open onClose={vi.fn()} label="x">
        <button type="button">前</button>
        <button type="button" data-autofocus>
          ここ
        </button>
      </Dialog>
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ここ" }));
  });

  it("中の autoFocus は尊重する", () => {
    render(<Harness withInput />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "題名" }));
  });

  it("Tab・Shift+Tab は中だけを循環し、背面へ抜けない", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    const first = screen.getByRole("button", { name: "一つ目" });
    const last = screen.getByRole("button", { name: "とじる" });
    last.focus();
    tab();
    expect(document.activeElement).toBe(first);
    tab(true);
    expect(document.activeElement).toBe(last);
  });

  it("背面へフォーカスが移ったら、中へ引き戻す", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    screen.getByRole("link", { name: "背面のリンク" }).focus();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  });

  it("Escape で閉じ、開く前のボタンにフォーカスが戻る", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("変換中の Escape では閉じない", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape", isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("中のボタンで閉じても、開く前のボタンへ戻る", () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    expect(document.activeElement).toBe(opener);
  });

  it("背景のタップで閉じる(パネルの中のタップでは閉じない)", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("開いている間は背面のスクロールを止め、閉じたら戻す", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.body.style.overflow).toBe("");
  });

  it("重なったときは、いちばん上のものだけが Escape に反応する", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Dialog open onClose={outer} label="外">
        <button type="button">外のボタン</button>
        <Dialog open onClose={inner} label="内">
          <button type="button">内のボタン</button>
        </Dialog>
      </Dialog>
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});
