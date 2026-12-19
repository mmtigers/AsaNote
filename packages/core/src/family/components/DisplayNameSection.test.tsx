// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DisplayNameSection } from "./DisplayNameSection";

const getMyDisplayName = vi.fn();
const saveMyDisplayName = vi.fn();
const toast = vi.fn();

vi.mock("../db/profiles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../db/profiles")>()),
  getMyDisplayName: () => getMyDisplayName(),
  saveMyDisplayName: (v: string) => saveMyDisplayName(v),
}));
vi.mock("../../platform/components/Toast", () => ({ useToast: () => toast }));
vi.mock("../../platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

beforeEach(() => {
  getMyDisplayName.mockReset();
  saveMyDisplayName.mockReset();
  toast.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(cleanup);

describe("DisplayNameSection", () => {
  it("今の呼び名を出し、変えるまでは保存ボタンを押せない", async () => {
    getMyDisplayName.mockResolvedValue("ママ");
    render(<DisplayNameSection />);
    const input = await screen.findByDisplayValue("ママ");
    const button = screen.getByRole("button", { name: "呼び名を保存する" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "おかあさん" } });
    expect(button.disabled).toBe(false);
  });

  it("保存すると、知らせを出して onSaved を呼ぶ", async () => {
    getMyDisplayName.mockResolvedValue(null);
    saveMyDisplayName.mockResolvedValue("パパ");
    const onSaved = vi.fn();
    render(<DisplayNameSection onSaved={onSaved} />);
    const input = screen.getByLabelText("あなたの呼び名");
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    fireEvent.change(input, { target: { value: "パパ" } });
    fireEvent.click(screen.getByRole("button", { name: "呼び名を保存する" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("パパ"));
    expect(saveMyDisplayName).toHaveBeenCalledWith("パパ");
    expect(toast).toHaveBeenCalledWith("呼び名を保存しました");
  });

  it("保存に失敗したら、英語の原文を出さずに欄の下へ知らせる", async () => {
    getMyDisplayName.mockResolvedValue(null);
    saveMyDisplayName.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<DisplayNameSection />);
    const input = screen.getByLabelText("あなたの呼び名");
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    fireEvent.change(input, { target: { value: "パパ" } });
    fireEvent.click(screen.getByRole("button", { name: "呼び名を保存する" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch("Failed to fetch");
    expect(toast).not.toHaveBeenCalled();
  });
});
