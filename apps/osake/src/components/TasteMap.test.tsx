import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drink, tasting } from "@/lib/testData";
import type { TastePoint } from "@/lib/taste";
import { TasteLegend, TasteMap } from "./TasteMap";

afterEach(cleanup);

function point(name: string, rating: 1 | 2 | 3): TastePoint {
  const d = drink({ name });
  return { drink: d, tasting: tasting(d.id, { rating }), x: 50, y: 50 };
}

describe("TasteMap(#600)", () => {
  const points = [point("山の雫", 1), point("海の風", 2), point("里の月", 3)];

  it("点は名前と評価が読まれるボタンで、押すとそのお酒が渡る", () => {
    const onSelect = vi.fn();
    render(<TasteMap kind="sake" points={points} pref={null} onSelect={onSelect} />);
    const map = screen.getByRole("group", { name: "好みの地図" });
    const buttons = within(map).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["山の雫・また飲みたい", "海の風・ふつう", "里の月・もういい"]);
    expect(buttons.every((b) => b.getAttribute("tabindex") === "0")).toBe(true);
    fireEvent.click(buttons[0]!);
    expect(onSelect).toHaveBeenLastCalledWith(points[0]);
  });

  it("キーボードの Enter・Space でも選べる", () => {
    const onSelect = vi.fn();
    render(<TasteMap kind="sake" points={points} pref={null} onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "海の風・ふつう" }), { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith(points[1]);
    fireEvent.keyDown(screen.getByRole("button", { name: "里の月・もういい" }), { key: " " });
    expect(onSelect).toHaveBeenLastCalledWith(points[2]);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("「また飲みたい」と「ふつう」は形でも見分けられる(ふつうは半分塗り)", () => {
    const { container } = render(<TasteMap kind="sake" points={points} pref={null} onSelect={() => {}} />);
    const dots = container.querySelectorAll('[data-testid="taste-dot"]');
    expect(dots[0]!.querySelector("path")).toBeNull();
    expect(dots[1]!.querySelector("path")).not.toBeNull();
  });
});

describe("TasteLegend(#600)", () => {
  it("3つの評価を、地図の点と同じ印で並べる", () => {
    const { container } = render(<TasteLegend />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["また飲みたい", "ふつう", "もういい"]);
    expect(container.querySelectorAll("svg")).toHaveLength(3);
    // ふつうの印は半分塗り(地図と同じ)。
    expect(items[1]!.querySelector("path")).not.toBeNull();
    expect(items[0]!.querySelector("circle")?.getAttribute("fill")).toBe("var(--accent)");
  });
});
