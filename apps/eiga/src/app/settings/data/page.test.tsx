import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkMovie, mkWatch } from "@/lib/fixtures";

const state = vi.hoisted(() => ({ eiga: {} as Record<string, unknown> }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => state.eiga }));
vi.mock("@note/core/platform/components/SettingsMenu", () => ({ SettingsPage: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import DataSettingsPage from "./page";

const loaded = {
  ready: true,
  loadFailed: false,
  userId: "u1",
  children: [],
  data: { movies: [mkMovie("1", { title: "星を数える人" })], watches: [mkWatch("w1", "1")], rank: ["1"] },
};

beforeEach(() => {
  state.eiga = loaded;
});
afterEach(cleanup);

describe("設定 › データ(#603)", () => {
  it("映画・観た記録・ランキングの入った JSON をコピーする", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<DataSettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: "コピーする" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("コピーしました"));
    const out = JSON.parse(writeText.mock.calls[0]?.[0] as string);
    expect(out.movies[0].title).toBe("星を数える人");
    expect(out.watches).toHaveLength(1);
    expect(out.ranking).toEqual([{ rank: 1, title: "星を数える人" }]);
  });

  it("読み込み中は書き出せず、理由を出す", () => {
    state.eiga = { ...loaded, ready: false };
    render(<DataSettingsPage />);
    expect((screen.getByRole("button", { name: "コピーする" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "ファイルに保存" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("読み込んでいます");
  });

  it("読み込みに失敗したときは書き出せず、理由を出す", () => {
    state.eiga = { ...loaded, loadFailed: true };
    render(<DataSettingsPage />);
    expect((screen.getByRole("button", { name: "コピーする" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("読み込めなかったため書き出せません。もう一度開いてください。");
  });
});
