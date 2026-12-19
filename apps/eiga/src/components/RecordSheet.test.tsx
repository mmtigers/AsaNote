import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkMovie, TODAY } from "@/lib/fixtures";

const mocks = vi.hoisted(() => ({
  createMovie: vi.fn(),
  addWatch: vi.fn(),
  deleteMovie: vi.fn(),
  reload: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  eiga: {} as Record<string, unknown>,
}));
vi.mock("@/lib/db/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/store")>()),
  createMovie: mocks.createMovie,
  addWatch: mocks.addWatch,
  deleteMovie: mocks.deleteMovie,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => mocks.eiga }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ open: mocks.open, close: mocks.close, wantWith: "me" }) }));

import { ToastProvider } from "@note/core/platform/components/Toast";
import { RecordSheet, createMovieWithWatch } from "./RecordSheet";

const showing = mkMovie("1", { title: "公開中の映画", releaseOn: TODAY });
const old = mkMovie("2", { title: "前の映画" });

beforeEach(() => {
  for (const m of [mocks.createMovie, mocks.addWatch, mocks.deleteMovie, mocks.reload, mocks.open, mocks.close]) m.mockReset();
  mocks.createMovie.mockImplementation(async (_input, id: string) => id);
  mocks.addWatch.mockResolvedValue(undefined);
  mocks.deleteMovie.mockResolvedValue(undefined);
  mocks.reload.mockResolvedValue(undefined);
  mocks.eiga = { data: { movies: [showing, old], watches: [], rank: [] }, today: TODAY, reload: mocks.reload };
});
afterEach(cleanup);

const renderSheet = (props: Parameters<typeof RecordSheet>[0]) => render(<ToastProvider><RecordSheet {...props} /></ToastProvider>);
const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("RecordSheet", () => {
  it("公開中の映画は「映画館」、ほかは「家」が選ばれた状態で開く(#606)", () => {
    renderSheet({ movieId: showing.id });
    expect(pressed("映画館")).toBe("true");
    cleanup();
    renderSheet({ movieId: old.id });
    expect(pressed("家")).toBe("true");
  });

  it("はじめての映画は、開いただけでは映画を作らず、もどるで閉じても何も残らない(#605)", () => {
    renderSheet({ movieId: null, newTitle: "新しい映画" });
    expect(screen.getByRole("heading", { name: "新しい映画" })).toBeTruthy();
    expect(pressed("家")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    expect(mocks.close).toHaveBeenCalled();
    expect(mocks.createMovie).not.toHaveBeenCalled();
    expect(mocks.deleteMovie).not.toHaveBeenCalled();
  });

  it("はじめての映画は「記録する」で映画と記録をまとめて作り、続けて順位を聞く(#605)", async () => {
    renderSheet({ movieId: null, newTitle: " 新しい映画 " });
    const save = screen.getByRole("button", { name: "記録する" });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    expect(mocks.createMovie).toHaveBeenCalledTimes(1);
    const [input, id] = mocks.createMovie.mock.calls[0] as [{ title: string }, string];
    expect(input.title).toBe("新しい映画");
    expect(mocks.addWatch).toHaveBeenCalledWith(expect.objectContaining({ movieId: id, place: "home" }), TODAY);
    expect(mocks.open).toHaveBeenCalledWith({ kind: "rank", movieId: id });
  });
});

describe("RecordSheet のラベル(#612)", () => {
  it("入力欄にラベルが結び付き、チップの群が見出しの名前つきのまとまりになる", () => {
    renderSheet({ movieId: showing.id });
    for (const name of ["観た日", "映画館の名前(任意)", "ひとこと"]) expect(screen.getByLabelText(name).tagName).toBe("INPUT");
    for (const name of ["どこで", "誰と", "どうだった?"]) expect(screen.getByRole("group", { name })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "家族で" }));
    expect(screen.getByRole("group", { name: "子どもの反応" })).toBeTruthy();
  });
});

describe("createMovieWithWatch(#605)", () => {
  const watch = { movieId: "fresh-1", watchedOn: TODAY, place: "home" as const, venue: "", withWhom: "alone" as const, rating: null, kidsReaction: null, comment: "" };

  it("記録で失敗したら作った映画を消し、失敗を伝える", async () => {
    mocks.addWatch.mockRejectedValue(new Error("network"));
    await expect(createMovieWithWatch("新しい映画", watch, TODAY)).rejects.toThrow("network");
    expect(mocks.createMovie).toHaveBeenCalledWith(expect.objectContaining({ title: "新しい映画" }), "fresh-1");
    expect(mocks.deleteMovie).toHaveBeenCalledWith("fresh-1");
  });

  it("やり直しても同じ id の映画を使う(二重にならない)", async () => {
    mocks.addWatch.mockRejectedValueOnce(new Error("network"));
    await expect(createMovieWithWatch("新しい映画", watch, TODAY)).rejects.toThrow();
    await expect(createMovieWithWatch("新しい映画", watch, TODAY)).resolves.toBe("fresh-1");
    expect(mocks.createMovie.mock.calls.map((c) => c[1])).toEqual(["fresh-1", "fresh-1"]);
  });
});
