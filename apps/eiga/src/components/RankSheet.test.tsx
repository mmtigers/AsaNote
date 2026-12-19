import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkMovie } from "@/lib/fixtures";

const mocks = vi.hoisted(() => ({ close: vi.fn(), placeInRanking: vi.fn(), eiga: {} as Record<string, unknown> }));
vi.mock("@/lib/db/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/store")>()),
  placeInRanking: mocks.placeInRanking,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => mocks.eiga }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ close: mocks.close }) }));

import { ToastProvider } from "@note/core/platform/components/Toast";
import { RankSheet } from "./RankSheet";

beforeEach(() => {
  mocks.close.mockReset();
  const movies = [mkMovie("new", { title: "今回の映画" }), ...["1", "2", "3"].map((id) => mkMovie(id, { title: `映画${id}` }))];
  mocks.eiga = { data: { movies, watches: [], rank: ["1", "2", "3"] }, userId: "u1", reload: vi.fn() };
});
afterEach(cleanup);

describe("RankSheet(#611)", () => {
  it("見出しは「どっちがよかった?」で、2つのボタンは同じ見た目", () => {
    render(<ToastProvider><RankSheet movieId="new" /></ToastProvider>);
    expect(screen.getByRole("heading", { name: "どっちがよかった?" })).toBeTruthy();
    const mine = screen.getByRole("button", { name: "今回の映画" });
    const other = screen.getByRole("button", { name: "映画2" });
    expect(mine.className).toBe(other.className);
  });

  it("「あと〇回」と「あとで決める」はそのまま", () => {
    render(<ToastProvider><RankSheet movieId="new" /></ToastProvider>);
    expect(screen.getByText(/あと2回/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "今回の映画" }));
    expect(screen.getByText(/あと1回/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "あとで決める" }));
    expect(mocks.close).toHaveBeenCalled();
  });
});
