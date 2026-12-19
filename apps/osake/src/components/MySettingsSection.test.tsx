import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/db/userSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/userSettings")>()),
  saveMyUserSettings: mocks.save,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { ToastProvider } from "@note/core/platform/components/Toast";
import { MySettingsSection } from "./MySettingsSection";

beforeEach(() => {
  mocks.save.mockReset();
});
afterEach(cleanup);

describe("MySettingsSection", () => {
  it("呼び名を保存できる(空なら null)", async () => {
    mocks.save.mockResolvedValue(undefined);
    const onSaved = vi.fn();
    render(<ToastProvider><MySettingsSection userId="u1" initial={{ displayName: "ママ" }} onSaved={onSaved} onError={vi.fn()} /></ToastProvider>);
    const input = screen.getByLabelText(/呼び名/) as HTMLInputElement;
    expect(input.value).toBe("ママ");
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ displayName: null }));
    expect(mocks.save).toHaveBeenCalledWith("u1", { displayName: null });
    expect(screen.getByRole("status").textContent).toBe("保存しました");
  });

  it("失敗したら知らせる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.save.mockRejectedValue(new Error("呼び名は20文字以内で入力してください"));
    const onError = vi.fn();
    const onSaved = vi.fn();
    render(<ToastProvider><MySettingsSection userId="u1" initial={{ displayName: null }} onSaved={onSaved} onError={onError} /></ToastProvider>);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining("呼び名は20文字以内")));
    expect(onSaved).not.toHaveBeenCalled();
  });
});
