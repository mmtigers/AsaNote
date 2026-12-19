import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FirstTimeTips } from "./FirstTimeTips";

const KEY = "test:first-time-tips";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("FirstTimeTips(#543)", () => {
  it("初めて開いたときは説明を出す", () => {
    render(<FirstTimeTips storageKey={KEY} tips={["記録できます", "あとから直せます", "家族と共有できます"]} />);
    expect(screen.getByRole("region", { name: "はじめての方へ" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("「閉じる」を押すと消え、開き直しても(再読み込み相当)出ない", () => {
    const { unmount } = render(<FirstTimeTips storageKey={KEY} tips={["a"]} />);
    fireEvent.click(screen.getByRole("button", { name: "説明を閉じる" }));
    expect(screen.queryByRole("region", { name: "はじめての方へ" })).toBeNull();
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    unmount();

    render(<FirstTimeTips storageKey={KEY} tips={["a"]} />);
    expect(screen.queryByRole("region", { name: "はじめての方へ" })).toBeNull();
  });
});
