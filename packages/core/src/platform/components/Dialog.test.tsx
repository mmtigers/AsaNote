import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomSheet, Dialog, prepareNavigationFromModal } from "./Dialog";
import { useUnsavedChangesGuard } from "./UnsavedChanges";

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
  afterEach(async () => {
    cleanup();
    document.body.style.overflow = "";
    // 履歴の後始末(reconcile の back)が届くのを待ってから、状態を消す(#644)。
    await new Promise((r) => setTimeout(r, 250));
    window.history.replaceState(null, "");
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

// 端末の「戻る」で、いちばん上のシートだけを閉じる(#644)。
describe("Dialog と履歴", () => {
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));
  const depth = () => (window.history.state as { noteModalDepth?: number } | null)?.noteModalDepth ?? 0;
  // 前のテストで積んだ履歴と混ざらないよう、深さ0の項目を土台にする。
  beforeEach(() => window.history.pushState(null, ""));
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 100));
    window.history.replaceState(null, "");
  });

  it("開くと履歴を1つ積み、戻るでシートだけが閉じる", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    expect(depth()).toBe(1);
    window.history.back();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(depth()).toBe(0);
  });

  it("ボタンで閉じたら、積んだ履歴も戻す(余計な項目が残らない)", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(depth()).toBe(0);
  });

  it("Escape で閉じても、積んだ履歴を戻す", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "開く" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(depth()).toBe(0);
  });

  it("重なったときは、戻るでいちばん上だけが閉じる", async () => {
    const outer = vi.fn();
    const inner = vi.fn();
    function Nested() {
      const [showInner, setShowInner] = useState(true);
      return (
        <Dialog open onClose={outer} label="外">
          <button type="button">外のボタン</button>
          <Dialog open={showInner} onClose={() => { inner(); setShowInner(false); }} label="内">
            <button type="button">内のボタン</button>
          </Dialog>
        </Dialog>
      );
    }
    render(<Nested />);
    expect(depth()).toBe(2);
    window.history.back();
    await settle();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "外" })).toBeTruthy();
    expect(depth()).toBe(1);
  });
});

describe("Dialog と履歴(閉じると同時に画面を移る)", () => {
  const depth = () => (window.history.state as { noteModalDepth?: number } | null)?.noteModalDepth ?? 0;
  beforeEach(() => window.history.pushState(null, ""));
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 100));
    window.history.replaceState(null, "", "/");
  });

  // 家電ノートの「買った」→「家電をふやす」: シートを閉じてすぐ router.push する。
  // Next.js は今の history.state を引き継いで積むので、移った先にも深さの印が付く。
  function CloseThenNavigate() {
    const [open, setOpen] = useState(true);
    return (
      <Dialog open={open} onClose={() => setOpen(false)} label="家電をふやす">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            window.history.pushState({ ...(window.history.state as object) }, "", "/?kind=bought&emp=1");
          }}
        >
          ふやす
        </button>
      </Dialog>
    );
  }

  // Next.js の画面の移動は、閉じた直後ではなく少し遅れて履歴に入る。
  function CloseThenReplaceLater() {
    const [open, setOpen] = useState(true);
    return (
      <Dialog open={open} onClose={() => setOpen(false)} label="家電をふやす">
        <button
          type="button"
          onClick={() => {
            prepareNavigationFromModal();
            setOpen(false);
            setTimeout(() => window.history.replaceState({ ...(window.history.state as object) }, "", "/?kind=bought&emp=2"), 150);
          }}
        >
          ふやす
        </button>
      </Dialog>
    );
  }

  it("遅れて移るときも、移り終わるのを待って印だけを直す(戻さない)", async () => {
    render(<CloseThenReplaceLater />);
    expect(depth()).toBe(1);
    const length = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "ふやす" }));
    await act(() => new Promise<void>((r) => setTimeout(r, 400)));
    expect(window.location.search).toBe("?kind=bought&emp=2");
    expect(depth()).toBe(0);
    expect(window.history.length).toBe(length);
  });

  it("移った画面を取り消さず、移った先の深さの印だけを直す", async () => {
    render(<CloseThenNavigate />);
    expect(depth()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "ふやす" }));
    await act(() => new Promise<void>((r) => setTimeout(r, 100)));
    expect(window.location.search).toBe("?kind=bought&emp=1");
    expect(depth()).toBe(0);
  });
});

describe("Dialog と履歴(入力途中)", () => {
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));
  const depth = () => (window.history.state as { noteModalDepth?: number } | null)?.noteModalDepth ?? 0;
  beforeEach(() => window.history.pushState(null, ""));
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 250));
    window.history.replaceState(null, "");
  });

  function DirtySheet() {
    const [open, setOpen] = useState(true);
    const guard = useUnsavedChangesGuard(true);
    if (!open) return <p>閉じました</p>;
    return (
      <>
        <BottomSheet open title="入力" onClose={() => guard.confirmLeave(() => setOpen(false))}>
          <input aria-label="題名" />
        </BottomSheet>
        {guard.dialog}
      </>
    );
  }

  it("戻るで確認が出て、入力を続けるとシートが残り、捨てると閉じる", async () => {
    render(<DirtySheet />);
    expect(depth()).toBe(1);
    window.history.back();
    await settle();
    expect(screen.getByText("入力中の内容を捨てますか?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "入力を続ける" }));
    await settle();
    expect(screen.getByRole("dialog", { name: "入力" })).toBeTruthy();
    expect(depth()).toBe(1);
    window.history.back();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    await settle();
    expect(screen.getByText("閉じました")).toBeTruthy();
    expect(depth()).toBe(0);
  });
});
