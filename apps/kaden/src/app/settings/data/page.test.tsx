import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startState } from "@/lib/state";
import DataSettingsPage from "./page";

// 「読み込む」は、家族みんなの記録を置き換える前に確かめる(#589)。
const current = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }, { key: "tv", year: 2020 }] });
const store = vi.hoisted(() => ({
  saveState: vi.fn(async () => ({ ok: true as const })),
  resetState: vi.fn(),
  clearLocalRecords: vi.fn(),
  leftoverLocalRecords: vi.fn(() => null),
  useKadenState: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => store);
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/components/shellContext", () => ({ useShell: () => ({ toast }) }));
vi.mock("@note/core/platform/components/SettingsMenu", () => ({ SettingsPage: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openImport(text: string) {
  store.useKadenState.mockReturnValue(current);
  render(<DataSettingsPage />);
  fireEvent.click(screen.getByRole("button", { name: "読み込む" }));
  fireEvent.change(screen.getByLabelText("書き出した文字を貼り付けてください"), { target: { value: text } });
  fireEvent.click(screen.getAllByRole("button", { name: "読み込む" }).at(-1)!);
}

const pasted = JSON.stringify(startState({ surname: "山田", family: 4, picks: [{ key: "rice", year: 2015 }] }));

describe("設定 › データの読み込み", () => {
  it("押すと確認が出て、置き換わる件数と写真が引き継がれないことを示す。「やめる」では何も変わらない", () => {
    openImport(pasted);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("家族みんなの記録を置き換えますか?");
    expect(dialog.textContent).toContain("いまの記録（家電2台・できごと0件・写真0枚）");
    expect(dialog.textContent).toContain("貼り付けた記録（家電1台・できごと0件）");
    expect(dialog.textContent).toContain("写真は引き継がれません");
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(store.saveState).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("「置き換える」を押したときだけ置き換える", async () => {
    openImport(pasted);
    expect(store.saveState).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "置き換える" }));
    expect(store.saveState).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("読み込みました"));
  });

  it("貼り付けた文字が読めないときは、確かめずに理由を出す", () => {
    openImport("これは記録ではない");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(store.saveState).not.toHaveBeenCalled();
  });
});
