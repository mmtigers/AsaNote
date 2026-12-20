import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FullPage } from "./ui";

type Page = "movie" | "record" | null;

let go: (p: Page) => void = () => {};
const current = (): string | null => document.querySelector("[data-page]")?.getAttribute("data-page") ?? null;

function App() {
  const [page, setPage] = useState<Page>(null);
  useEffect(() => {
    go = setPage;
  }, []);
  return page ? <FullPage key={page} title="テスト" onClose={() => setPage(null)}><span data-page={page} /></FullPage> : null;
}

// history.back() と popstate は非同期に届く
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));
const show = async (p: Page) => {
  act(() => go(p));
  await settle();
};
const onPage = () => ((window.history.state as { noteModalDepth?: number } | null)?.noteModalDepth ?? 0) > 0;

describe.each([
  ["通常", false],
  ["StrictMode", true],
])("FullPage と履歴(%s)", (_, strict) => {
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 100));
    window.history.replaceState(null, "");
  });
  const mount = () => render(strict ? <StrictMode><App /></StrictMode> : <App />);

  it("全画面から別の全画面に移っても、移った先が閉じない", async () => {
    mount();
    await show("movie");
    await show("record");
    expect(current()).toBe("record");
    expect(onPage()).toBe(true);
  });

  // back() が効くのは後から。同じ流れの中で呼ぶと、移った先が張った popstate に届いて閉じてしまう(実ブラウザの挙動)。
  it("移る途中で history.back() を呼ばない", async () => {
    mount();
    await show("movie");
    const back = vi.spyOn(window.history, "back");
    await show("record");
    expect(back).not.toHaveBeenCalled();
    back.mockRestore();
  });

  it("移った先でも、端末の戻るで閉じる", async () => {
    mount();
    await show("movie");
    await show("record");
    window.history.back();
    await settle();
    expect(current()).toBeNull();
    expect(onPage()).toBe(false);
  });

  it("画面のボタンで閉じたら、積んだ履歴も戻す", async () => {
    mount();
    await show("movie");
    await show(null);
    expect(onPage()).toBe(false);
  });
});
