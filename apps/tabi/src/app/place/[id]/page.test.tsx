import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { place, visitOn } from "@/lib/testData";
import type { Place } from "@/lib/types";

// #621: 行きたい場所の画面で理由を直せ、消すときは行きたい場所向けの確認文が出て、消したら「行きたい」へ戻る。
const m = vi.hoisted(() => ({ id: "w1", places: [] as Place[], editPlace: vi.fn(), removePlace: vi.fn(), replace: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: m.id }), useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: m.replace }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/db/places", () => ({ signedPhotoUrls: async () => new Map() }));
vi.mock("@note/core/platform/components/Toast", () => ({ useToast: () => m.toast }));
vi.mock("@/lib/TabiProvider", () => ({
  useTabi: () => ({
    ready: true, signedIn: true, me: "me", places: m.places, children: [], inGroup: false, error: null,
    nameOf: () => "家族", editPlace: m.editPlace, removePlace: m.removePlace, rate: vi.fn(), toggleShared: vi.fn(), removeVisit: vi.fn(),
  }),
}));

import PlacePage from "./page";

const want = place({ id: "w1", name: "清水寺", pref: "26", wanted: true, wantNote: "紅葉を見たい", shared: true });
const went = place({ id: "p1", name: "姫路城", pref: "28", visits: [visitOn("2026-05-01", 1)] });

beforeEach(() => {
  vi.clearAllMocks();
  m.places = [want, went];
  m.editPlace.mockResolvedValue(true);
  m.removePlace.mockResolvedValue(true);
});
afterEach(cleanup);

describe("場所の画面(行きたい場所)", () => {
  it("「名前・場所・理由を直す」で行きたい理由を直して保存できる", async () => {
    m.id = "w1";
    render(<PlacePage />);
    fireEvent.click(screen.getByRole("button", { name: "名前・場所・理由を直す" }));
    const note = screen.getByRole("textbox", { name: /行きたい理由/ }) as HTMLInputElement;
    expect(note.value).toBe("紅葉を見たい");
    fireEvent.change(note, { target: { value: "夜のライトアップ" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "直す" }));
    });
    expect(m.editPlace).toHaveBeenCalledWith("w1", expect.objectContaining({ name: "清水寺", wantNote: "夜のライトアップ" }));
  });

  it("消すときは行きたい場所向けの確認文が出て、消したら「行きたい」へ戻る", async () => {
    m.id = "w1";
    render(<PlacePage />);
    fireEvent.click(screen.getByRole("button", { name: "この場所を消す" }));
    expect(screen.getByRole("alertdialog", { name: "行きたい場所を消しますか" })).toBeTruthy();
    expect(screen.getByText("行きたい場所「清水寺」を消します。家族の「行きたい」の一覧からも消えます。")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "消す" }));
    });
    expect(m.removePlace).toHaveBeenCalledWith("w1");
    expect(m.replace).toHaveBeenCalledWith("/want");
  });
});

describe("場所の画面(行った場所)", () => {
  it("「直す」に理由の欄は出ず、理由は送らない。消したらホームへ戻る", async () => {
    m.id = "p1";
    render(<PlacePage />);
    fireEvent.click(screen.getByRole("button", { name: "名前・場所を直す" }));
    expect(screen.queryByRole("textbox", { name: /行きたい理由/ })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "直す" }));
    });
    expect(m.editPlace.mock.calls[0]![1]).not.toHaveProperty("wantNote");

    fireEvent.click(screen.getByRole("button", { name: "この場所を消す" }));
    expect(screen.getByText(/場所ごと消します/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "消す" }));
    });
    expect(m.replace).toHaveBeenCalledWith("/");
  });
});
