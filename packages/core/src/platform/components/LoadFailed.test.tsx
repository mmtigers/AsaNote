import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOAD_FAILED_MESSAGE, LoadFailed } from "./LoadFailed";

afterEach(cleanup);

describe("LoadFailed(#529)", () => {
  it("失敗したことと「もう一度読み込む」を出し、押すと読み直す", async () => {
    const onRetry = vi.fn(() => Promise.resolve());
    render(<LoadFailed message="通信できませんでした" onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain(LOAD_FAILED_MESSAGE);
    expect(screen.getByText("通信できませんでした")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    await waitFor(() => expect(onRetry).toHaveBeenCalled());
  });
});
