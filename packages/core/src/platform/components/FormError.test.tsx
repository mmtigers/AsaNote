import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionError, FieldError, focusField } from "./FormError";

afterEach(cleanup);

describe("FormError(#515)", () => {
  it("ActionError・FieldError は、文があるときだけ role=alert で出す", () => {
    const { rerender } = render(<ActionError message={null} />);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<ActionError message="保存できませんでした" />);
    expect(screen.getByRole("alert").textContent).toBe("保存できませんでした");
    rerender(<FieldError id="e" message="名前を入れてください" />);
    expect(screen.getByRole("alert").id).toBe("e");
  });

  it("focusField は、欄の中の最初の入力へフォーカスを移す", () => {
    render(
      <section id="field-rating" tabIndex={-1}>
        <button type="button">よかった</button>
      </section>
    );
    focusField("field-rating");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "よかった" }));
  });
});

describe("ActionError の再試行(#645)", () => {
  it("onRetry があるときだけ「もう一度読み込む」(44px)を出し、押している間は無効になる", async () => {
    let resolve!: () => void;
    const onRetry = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<ActionError message="読み込みに失敗しました" onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "もう一度読み込む" });
    expect(button.className).toContain("min-h-11");
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "読み込んでいます…" })).toHaveProperty("disabled", true));
    resolve();
    await waitFor(() => expect(screen.getByRole("button", { name: "もう一度読み込む" })).toHaveProperty("disabled", false));
  });

  it("onRetry が無ければ再試行ボタンを出さない(書き込みの失敗)", () => {
    render(<ActionError message="保存できませんでした" />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
