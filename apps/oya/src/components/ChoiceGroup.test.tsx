import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MEAL_CHOICES } from "@/constants/choices";
import { ChoiceGroup, UNANSWERED_LABEL } from "./ChoiceGroup";

afterEach(() => cleanup());

describe("ChoiceGroup", () => {
  it("選ぶと値を返し、選んだものをもう一度押すと未入力(null)に戻す", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ChoiceGroup label="朝食" choices={MEAL_CHOICES} value={null} onChange={onChange} />);
    expect(screen.getByText(UNANSWERED_LABEL)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "食べていない" }));
    expect(onChange).toHaveBeenLastCalledWith("none");

    rerender(<ChoiceGroup label="朝食" choices={MEAL_CHOICES} value="none" onChange={onChange} />);
    expect(screen.getByRole("radio", { name: "食べていない" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(UNANSWERED_LABEL)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "食べていない" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("選んだボタンにだけ ✓ を付ける(塗り色だけで伝えない。#528)", () => {
    render(<ChoiceGroup label="朝食" choices={MEAL_CHOICES} value="none" onChange={vi.fn()} />);
    expect(screen.getByRole("radio", { name: "食べていない" }).querySelector("[data-testid=choice-check]")).toBeTruthy();
    expect(screen.getAllByTestId("choice-check")).toHaveLength(1);
  });

  it("未入力のときは、見出しの横に「まだ選んでいません」を出し、読み上げでも選択肢のまとまりと一緒に読ませる(#573)", () => {
    const { rerender } = render(<ChoiceGroup label="朝食" choices={MEAL_CHOICES} value={null} onChange={vi.fn()} />);
    const group = screen.getByRole("radiogroup", { name: "朝食" });
    const describedBy = group.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toBe(UNANSWERED_LABEL);
    expect(screen.getByRole("group").textContent).toContain(`朝食${UNANSWERED_LABEL}`);

    rerender(<ChoiceGroup label="朝食" choices={MEAL_CHOICES} value="ate" onChange={vi.fn()} />);
    expect(screen.getByRole("radiogroup", { name: "朝食" }).getAttribute("aria-describedby")).toBeNull();
  });
});
