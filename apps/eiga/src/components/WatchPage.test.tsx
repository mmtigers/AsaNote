import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkMovie, mkWatch } from "@/lib/fixtures";

const mocks = vi.hoisted(() => ({
  removeFromRanking: vi.fn(),
  placeInRanking: vi.fn(),
  deleteWatch: vi.fn(),
  reload: vi.fn(),
  setError: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  eiga: {} as Record<string, unknown>,
}));
vi.mock("@/lib/db/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/store")>()),
  removeFromRanking: mocks.removeFromRanking,
  placeInRanking: mocks.placeInRanking,
  deleteWatch: mocks.deleteWatch,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => mocks.eiga }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ open: mocks.open, close: mocks.close }) }));

import { ToastProvider } from "@note/core/platform/components/Toast";
import { WatchPage } from "./WatchPage";

const movies = [mkMovie("1", { title: "一番の映画" }), mkMovie("2", { title: "二番の映画" })];
const watches = [mkWatch("w1", "1"), mkWatch("w2", "2")];

beforeEach(() => {
  for (const m of Object.values(mocks)) if (typeof m === "function") (m as ReturnType<typeof vi.fn>).mockReset();
  mocks.removeFromRanking.mockResolvedValue(undefined);
  mocks.placeInRanking.mockResolvedValue(undefined);
  mocks.reload.mockResolvedValue(undefined);
  mocks.eiga = { data: { movies, watches, rank: ["1", "2"] }, userId: "u1", reload: mocks.reload, setError: mocks.setError };
});
afterEach(cleanup);

const renderPage = (watchId: string) => render(<ToastProvider><WatchPage watchId={watchId} /></ToastProvider>);

describe("WatchPage(#607)", () => {
  it("順位を出し、ランキングから外すと記録を残したまま順位だけを外す。知らせから元に戻せる", async () => {
    renderPage("w2");
    expect(screen.getByText("🏆 いま2位")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ランキングから外す" }));
    await waitFor(() => expect(screen.getByText("ランキングから外しました")).toBeTruthy());
    expect(mocks.removeFromRanking).toHaveBeenCalledWith("u1", "2");
    expect(mocks.deleteWatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    await waitFor(() => expect(mocks.placeInRanking).toHaveBeenCalledWith("u1", "2", 1));
  });

  it("順位がなければ「まだ順位なし」と「順位をつける」を出し、2択に進める", () => {
    mocks.eiga = { ...mocks.eiga, data: { movies, watches, rank: ["1"] } };
    renderPage("w2");
    expect(screen.getByText("まだ順位なし")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ランキングから外す" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "順位をつける" }));
    expect(mocks.open).toHaveBeenCalledWith({ kind: "rank", movieId: "2" });
  });

  it("下のバーの「もう一度観た」で記録の入力を、画面の中のボタンで映画の画面を開く", () => {
    renderPage("w1");
    fireEvent.click(screen.getByRole("button", { name: "🎫 もう一度観た" }));
    expect(mocks.open).toHaveBeenCalledWith({ kind: "record", movieId: "1" });
    fireEvent.click(screen.getByRole("button", { name: "映画を見る" }));
    expect(mocks.open).toHaveBeenCalledWith({ kind: "movie", movieId: "1" });
  });
});
