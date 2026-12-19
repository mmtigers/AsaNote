import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsPeriodSwitcher } from "./StatsPeriodSwitcher";

afterEach(cleanup);

describe("StatsPeriodSwitcher(#546)", () => {
  it("30日・90日・すべてを並べ、選んでいる期間が aria-pressed で分かる", () => {
    const onChange = vi.fn();
    render(<StatsPeriodSwitcher value="30d" onChange={onChange} />);
    expect(screen.getByRole("group", { name: "集計する期間" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /30日/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /90日/ }).getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /すべて/ }));
    expect(onChange).toHaveBeenCalledWith("all");
  });
});
