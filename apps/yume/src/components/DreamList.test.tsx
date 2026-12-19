import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNDECIDED, type Dream } from "@/lib/dreams";
import { DreamList } from "./DreamList";

afterEach(cleanup);

const done: Dream = {
  id: "f1",
  createdBy: "u1",
  title: "富士山に登る",
  memo: "",
  label: "family",
  when: UNDECIDED,
  color: null,
  emoji: null,
  fulfilledOn: "2026-08-10",
  fulfilledNote: null,
  createdAt: "2026-01-01T00:00:00Z",
};

function renderList(open: boolean, onToggle = vi.fn()) {
  return render(<DreamList sections={[]} fulfilled={[done]} people={[]} names={new Map()} currentYear={2026} fulfilledOpen={open} onFulfilledToggle={onToggle} />);
}

describe("DreamList の「叶ったこと」(#587)", () => {
  it("閉じているときは ▸、開いているときは ▾ を出す。印は読み上げない", () => {
    const { rerender } = renderList(false);
    const marker = screen.getByTestId("fulfilled-marker");
    expect(marker.textContent).toBe("▸");
    expect(marker.getAttribute("aria-hidden")).toBe("true");
    rerender(<DreamList sections={[]} fulfilled={[done]} people={[]} names={new Map()} currentYear={2026} fulfilledOpen onFulfilledToggle={vi.fn()} />);
    expect(screen.getByTestId("fulfilled-marker").textContent).toBe("▾");
  });

  it("開け閉めは今までどおり onFulfilledToggle に伝わる", () => {
    const onToggle = vi.fn();
    const { container } = renderList(false, onToggle);
    const details = container.querySelector("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(onToggle).toHaveBeenCalledWith(true);
  });
});
