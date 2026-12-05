// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiaisonMemoTabs } from "./LiaisonMemoTabs";

afterEach(cleanup);

describe("LiaisonMemoTabs", () => {
  it("詳細設定・今週・これまでの順に並び、選択中だけ aria-selected になる", () => {
    render(<LiaisonMemoTabs value="current" onChange={() => {}} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["詳細設定", "今週", "これまで"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
  });

  it("押したタブを通知する", () => {
    const onChange = vi.fn();
    render(<LiaisonMemoTabs value="current" onChange={onChange} />);
    fireEvent.click(screen.getByRole("tab", { name: "これまで" }));
    expect(onChange).toHaveBeenCalledWith("history");
  });
});
