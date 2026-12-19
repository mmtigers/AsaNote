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
import { EMPTY_USER_SETTINGS, type UserSettings } from "@/lib/db/userSettings";

function setup(initial: UserSettings = EMPTY_USER_SETTINGS) {
  const onSaved = vi.fn();
  const onError = vi.fn();
  render(
    <ToastProvider>
      <MySettingsSection userId="u1" initial={initial} currentYear={2026} onSaved={onSaved} onError={onError} />
    </ToastProvider>
  );
  return { onSaved, onError };
}

beforeEach(() => {
  mocks.save.mockReset();
});
afterEach(cleanup);

describe("MySettingsSection", () => {
  it("保存してある呼び名と生まれ年を出す。生まれ年は「入れない」と今年〜1930年から選ぶ", () => {
    setup({ displayName: "ママ", birthYear: 1990 });
    expect((screen.getByLabelText(/呼び名/) as HTMLInputElement).value).toBe("ママ");
    const select = screen.getByLabelText(/生まれ年/) as HTMLSelectElement;
    expect(select.value).toBe("1990");
    expect(select.options[0]!.textContent).toBe("入れない");
    expect(select.options[1]!.textContent).toBe("2026年");
    expect(select.options[select.options.length - 1]!.textContent).toBe("1930年");
  });

  it("呼び名と生まれ年を保存できる", async () => {
    mocks.save.mockResolvedValue(undefined);
    const { onSaved } = setup();
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: " パパ " } });
    fireEvent.change(screen.getByLabelText(/生まれ年/), { target: { value: "1988" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ displayName: "パパ", birthYear: 1988 }));
    expect(mocks.save).toHaveBeenCalledWith("u1", { displayName: "パパ", birthYear: 1988 }, 2026);
    expect(screen.getByRole("status").textContent).toBe("保存しました");
  });

  it("「入れない」を選ぶと、生まれ年を空にして保存する", async () => {
    mocks.save.mockResolvedValue(undefined);
    setup({ displayName: "ママ", birthYear: 1990 });
    fireEvent.change(screen.getByLabelText(/生まれ年/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith("u1", { displayName: "ママ", birthYear: null }, 2026));
  });

  it("保存に失敗したら、エラーを伝える", async () => {
    mocks.save.mockRejectedValue(new Error("呼び名は20文字以内で入力してください"));
    const { onSaved, onError } = setup();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining("呼び名は20文字以内")));
    expect(onSaved).not.toHaveBeenCalled();
  });
});
