import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "./page";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("ホーム(土台)", () => {
  it("名前・更新履歴への案内・準備中の説明を表示する", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: /ゆめノート/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /更新しました/ }).getAttribute("href")).toBe("/updates");
    expect(screen.getByText(/ただいま準備中です/)).toBeTruthy();
  });
});
