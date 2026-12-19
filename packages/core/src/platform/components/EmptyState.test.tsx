import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "./EmptyState";

afterEach(cleanup);

describe("EmptyState(#542)", () => {
  it("文と補足、画面を移るボタン(リンク)を出す", () => {
    render(<EmptyState title="記録がまだ無いです" description="続けると傾向が見えます" action={{ label: "記録する", href: "/" }} />);
    expect(screen.getByText("記録がまだ無いです")).toBeTruthy();
    expect(screen.getByText("続けると傾向が見えます")).toBeTruthy();
    expect(screen.getByRole("link", { name: "記録する" }).getAttribute("href")).toBe("/");
  });

  it("その場の操作のボタンも出せる", () => {
    const onClick = vi.fn();
    render(<EmptyState title="0件です" action={{ label: "しぼり込みをはずす", onClick }} />);
    fireEvent.click(screen.getByRole("button", { name: "しぼり込みをはずす" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ボタンが無ければ文だけ", () => {
    render(<EmptyState title="0件です" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
