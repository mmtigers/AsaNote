import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkMovie, mkWatch, TODAY } from "@/lib/fixtures";
import { NO_FILTER, type RankFilter } from "@/lib/ranking";

const mocks = vi.hoisted(() => ({
  placeInRanking: vi.fn(),
  reload: vi.fn(),
  setError: vi.fn(),
  setF: vi.fn(),
  filter: null as unknown,
  eiga: {} as Record<string, unknown>,
}));
vi.mock("@/lib/db/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/store")>()),
  placeInRanking: mocks.placeInRanking,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => mocks.eiga }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ open: vi.fn(), rankFilter: mocks.filter, setRankFilter: mocks.setF }) }));
vi.mock("@/components/Screen", () => ({ Screen: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import RankPage from "./page";

const movies = ["1", "2", "3"].map((id) => mkMovie(id, { title: `映画${id}`, genres: ["アニメ"] }));
const watches = [mkWatch("a", "1", { place: "theater", watchedOn: "2026-05-01" }), mkWatch("b", "2"), mkWatch("c", "3")];

const titles = () => within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent?.match(/映画\d/)?.[0]);
const row = (title: string) => screen.getByText(title).closest("li") as HTMLElement;
const down = (title: string) => within(row(title)).getByRole("button", { name: "1つ下へ" }) as HTMLButtonElement;

beforeEach(() => {
  for (const m of [mocks.placeInRanking, mocks.reload, mocks.setError, mocks.setF]) m.mockReset();
  mocks.reload.mockResolvedValue(undefined);
  mocks.filter = NO_FILTER;
  mocks.eiga = { data: { movies, watches, rank: ["1", "2", "3"] }, today: TODAY, userId: "u1", reload: mocks.reload, setError: mocks.setError };
});
afterEach(cleanup);

describe("ランキングの▲▼(#610)", () => {
  it("押すと保存を待たずに並びが変わり、保存中はその行の▲▼が押せない", async () => {
    let finish: () => void = () => {};
    mocks.placeInRanking.mockImplementation(() => new Promise<void>((r) => (finish = r)));
    render(<RankPage />);
    fireEvent.click(down("映画1"));
    expect(titles()).toEqual(["映画2", "映画1", "映画3"]);
    expect(down("映画1").disabled).toBe(true);
    expect(row("映画1").getAttribute("aria-busy")).toBe("true");
    await waitFor(() => expect(mocks.placeInRanking).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
    expect(mocks.placeInRanking).toHaveBeenCalledWith("u1", "1", 1);
  });

  it("続けて押しても、押した順に保存し、押した回数どおりに動く", async () => {
    const calls: Array<() => void> = [];
    mocks.placeInRanking.mockImplementation(() => new Promise<void>((r) => calls.push(r)));
    render(<RankPage />);
    fireEvent.click(down("映画1"));
    fireEvent.click(down("映画2"));
    // 映画1 を下へ → 2,1,3。映画2 を下へ → 1,2,3。
    expect(titles()).toEqual(["映画1", "映画2", "映画3"]);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => calls[0]?.());
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => calls[1]?.());
    await waitFor(() => expect(mocks.reload).toHaveBeenCalledTimes(1));
    expect(mocks.placeInRanking.mock.calls).toEqual([
      ["u1", "1", 1],
      ["u1", "2", 1],
    ]);
  });

  it("保存に失敗すると元の並びに戻し、エラーを出す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.placeInRanking.mockRejectedValue(new Error("network"));
    render(<RankPage />);
    fireEvent.click(down("映画1"));
    await waitFor(() => expect(mocks.setError).toHaveBeenCalledWith(expect.stringContaining("並べ替えに失敗しました")));
    expect(titles()).toEqual(["映画1", "映画2", "映画3"]);
  });
});

describe("ランキングの絞り込みの要約(#613)", () => {
  it("絞り込み中だけ、条件の要約と「すべてに戻す」を出す", () => {
    mocks.filter = { ...NO_FILTER, year: 2026, place: "theater" } satisfies RankFilter;
    render(<RankPage />);
    expect(screen.getByText("2026年・映画館")).toBeTruthy();
    expect(screen.getByText("並べ替えは、すべてに戻すとできます")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "すべてに戻す" }));
    expect(mocks.setF).toHaveBeenCalledWith(NO_FILTER);
  });

  it("何も絞っていないときは、要約も「すべてに戻す」も出さない", () => {
    render(<RankPage />);
    expect(screen.queryByText(/で絞り込み中/)).toBeNull();
    expect(screen.queryByRole("button", { name: "すべてに戻す" })).toBeNull();
  });
});
