import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
