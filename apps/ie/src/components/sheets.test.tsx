import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Item } from "@/lib/progress";
import type { useIe } from "@/lib/useIe";
import { ItemSheet } from "./ItemSheet";
import { NewItemSheet } from "./NewItemSheet";
import { PresetPrompt } from "./PresetPrompt";

type Ie = ReturnType<typeof useIe>;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function deferred() {
  let resolve: (v: boolean) => void = () => undefined;
  const promise = new Promise<boolean>((r) => (resolve = r));
  return { promise, resolve };
}

function makeIe(actions: Partial<Ie["actions"]> = {}): Ie {
  return {
    now: { year: 2026, month: 12, today: "2026-12-19" },
    error: null,
    actions: {
      addCheck: vi.fn(async () => true),
      toggle: vi.fn(),
      removeCheck: vi.fn(),
      changeItem: vi.fn(),
      saveMemo: vi.fn(),
      removeItem: vi.fn(),
      createItem: vi.fn(),
      createPresets: vi.fn(async () => true),
      ...actions,
    },
  } as unknown as Ie;
}

const item: Item = {
  id: "i1",
  title: "大掃除",
  month: 12,
  memos: { 2025: "去年のメモ" },
  checks: [
    { id: "c1", itemId: "i1", year: 2026, text: "窓", sort: 1, doneOn: null, doneBy: null },
    { id: "c0", itemId: "i1", year: 2025, text: "換気扇", sort: 1, doneOn: "2025-12-28", doneBy: "me" },
  ],
};

// 処理中は押せなくし、二度押しで項目・チェックが重複しないようにする(#596)。
describe("二度押しの防止", () => {
  it("「この5つを入れる」は、入れ終わるまで押せず「入れています...」になる。素早く2回押しても1回だけ", async () => {
    const d = deferred();
    const ie = makeIe({ createPresets: vi.fn(() => d.promise) });
    render(<PresetPrompt ie={ie} />);
    const button = screen.getByRole("button", { name: "この5つを入れる" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(ie.actions.createPresets).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "入れています..." })).toHaveProperty("disabled", true);
    await act(async () => d.resolve(false));
    // 失敗したら押せる状態に戻す
    expect(screen.getByRole("button", { name: "この5つを入れる" })).toHaveProperty("disabled", false);
  });

  it("チェックの「足す」は、足し終わるまで「足す」も Enter も受け付けない", async () => {
    const d = deferred();
    const ie = makeIe({ addCheck: vi.fn(() => d.promise) });
    render(<ItemSheet item={item} ie={ie} onClose={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "チェックを足す" });
    fireEvent.change(input, { target: { value: "網戸" } });
    fireEvent.click(screen.getByRole("button", { name: "足す" }));
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "足しています..." }));
    expect(ie.actions.addCheck).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(true));
    expect(screen.getByRole("button", { name: "足す" })).toHaveProperty("disabled", false);
  });
});

// 直せる題名と、見るだけの過去の年のチェックを、見た目と読み上げで区別する(#597)。
describe("項目のシートの、直せるものと見るだけのもの", () => {
  it("今年は、題名に ✏️ が付き、チェックは押せる", () => {
    const ie = makeIe();
    render(<ItemSheet item={item} ie={ie} onClose={vi.fn()} />);
    const title = screen.getByRole("textbox", { name: "題名" });
    expect(title.parentElement?.textContent).toContain("✏️");
    expect(title.parentElement?.className).toContain("border-b-2");
    const check = screen.getByRole("checkbox", { name: "窓" });
    expect(check.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(check);
    expect(ie.actions.toggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("過去の年は見るだけです")).toBeNull();
  });

  it("過去の年は、チェックが aria-disabled で薄く出て、押しても何もしない。「過去の年は見るだけです」を出す", async () => {
    const ie = makeIe();
    render(<ItemSheet item={item} ie={ie} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "2025" }));
    await vi.waitFor(() => expect(screen.getByText("過去の年は見るだけです")).toBeTruthy());
    const check = screen.getByRole("checkbox", { name: "換気扇" });
    expect(check.getAttribute("aria-disabled")).toBe("true");
    expect(check.className).toContain("opacity-60");
    fireEvent.click(check);
    expect(ie.actions.toggle).not.toHaveBeenCalled();
  });
});

// 「毎年のことを足す」の題名は必須だと示し、空の間は押せない理由を出す(#598)。
describe("毎年のことを足す の題名", () => {
  it("題名は必須と示し、空の間はボタンの近くに理由を出す。入れると理由が消えて押せる", () => {
    render(<NewItemSheet ie={makeIe()} onClose={vi.fn()} onCreated={vi.fn()} />);
    const title = screen.getByRole("textbox", { name: "題名" });
    expect(title.getAttribute("aria-required")).toBe("true");
    expect(screen.getByText("(必須)")).toBeTruthy();
    const button = screen.getByRole("button", { name: "足す" });
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-describedby")).toBe("new-item-reason");
    expect(document.getElementById("new-item-reason")?.textContent).toBe("題名を入れると足せます");
    fireEvent.change(title, { target: { value: "エアコンの掃除" } });
    expect(screen.queryByText("題名を入れると足せます")).toBeNull();
    expect(screen.getByRole("button", { name: "足す" })).toHaveProperty("disabled", false);
  });
});

// 題名・メモは onBlur でなく、閉じる・年を切り替える・入力が止まったときに保存する(#649)。
describe("項目のシートの自動保存", () => {
  it("メモと題名を入力してすぐ「とじる」を押しても、保存してから閉じる", async () => {
    const onClose = vi.fn();
    const ie = makeIe({ changeItem: vi.fn(async () => true), saveMemo: vi.fn(async () => true) });
    render(<ItemSheet item={item} ie={ie} onClose={onClose} />);
    fireEvent.change(screen.getByRole("textbox", { name: "題名" }), { target: { value: "大掃除2026" } });
    fireEvent.change(screen.getByRole("textbox", { name: /2026年のメモ/ }), { target: { value: "窓は午前" } });
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(ie.actions.changeItem).toHaveBeenCalledWith(item, { title: "大掃除2026", month: 12 });
    expect(ie.actions.saveMemo).toHaveBeenCalledWith(item, 2026, "窓は午前");
  });

  it("Escape で閉じても保存する", async () => {
    const onClose = vi.fn();
    const ie = makeIe({ saveMemo: vi.fn(async () => true) });
    render(<ItemSheet item={item} ie={ie} onClose={onClose} />);
    fireEvent.change(screen.getByRole("textbox", { name: /2026年のメモ/ }), { target: { value: "メモ" } });
    fireEvent.keyDown(document, { key: "Escape" });
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(ie.actions.saveMemo).toHaveBeenCalledWith(item, 2026, "メモ");
  });

  it("メモを入力して年のチップを押すと、元の年のメモを保存してから切り替える", async () => {
    const ie = makeIe({ saveMemo: vi.fn(async () => true) });
    render(<ItemSheet item={item} ie={ie} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: /2026年のメモ/ }), { target: { value: "今年のメモ" } });
    fireEvent.click(screen.getByRole("button", { name: "2025" }));
    await vi.waitFor(() => expect(screen.getByText("過去の年は見るだけです")).toBeTruthy());
    expect(ie.actions.saveMemo).toHaveBeenCalledWith(item, 2026, "今年のメモ");
  });

  it("保存に失敗したら閉じず、入力を残して理由を出す", async () => {
    const onClose = vi.fn();
    const ie = makeIe({ saveMemo: vi.fn(async () => false) });
    render(<ItemSheet item={item} ie={ie} onClose={onClose} />);
    const memo = screen.getByRole("textbox", { name: /2026年のメモ/ }) as HTMLTextAreaElement;
    fireEvent.change(memo, { target: { value: "消えないメモ" } });
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    await vi.waitFor(() => expect(screen.getByText(/保存できませんでした/)).toBeTruthy());
    expect(onClose).not.toHaveBeenCalled();
    expect(memo.value).toBe("消えないメモ");
  });

  it("題名を空にして閉じたら、題名は変更しない", async () => {
    const onClose = vi.fn();
    const ie = makeIe({ changeItem: vi.fn(async () => true) });
    render(<ItemSheet item={item} ie={ie} onClose={onClose} />);
    fireEvent.change(screen.getByRole("textbox", { name: "題名" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(ie.actions.changeItem).not.toHaveBeenCalled();
  });
});
