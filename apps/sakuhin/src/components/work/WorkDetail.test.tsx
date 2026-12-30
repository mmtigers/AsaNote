import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChildProfile } from "@/lib/db/childProfiles";
import type { Work } from "@/lib/db/works";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), updateWork: vi.fn(), trashWork: vi.fn(), getPhotoUrls: vi.fn(), listWorkPhotos: vi.fn(async () => []) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/db/works", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/works")>()),
  updateWork: mocks.updateWork,
  trashWork: mocks.trashWork,
  getPhotoUrls: mocks.getPhotoUrls,
  listWorkPhotos: mocks.listWorkPhotos,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/today", () => ({ todayString: () => "2026-11-28" }));

import { WorkDetail } from "./WorkDetail";

const hana: ChildProfile = { id: "c1", name: "はな", created_by: "me", created_at: "x", birth_date: "2021-08-20", museum_name: null };
const sota: ChildProfile = { id: "c2", name: "そうた", created_by: "me", created_at: "y", birth_date: null, museum_name: null };

function work(id: string, madeOn: string, extra: Partial<Work> = {}): Work {
  return {
    id,
    childId: "c1",
    createdBy: "me",
    madeOn,
    title: "",
    kind: "drawing",
    memo: "",
    frame: "copper",
    isFeatured: false,
    imagePath: `u/${id}.jpg`,
    thumbPath: `u/${id}_thumb.jpg`,
    width: 600,
    height: 800,
    createdAt: `${madeOn}T00:00:00Z`,
    deletedAt: null,
    ...extra,
  };
}

const w1 = work("w1", "2026-11-20", { title: "ママとうさぎ", memo: "うさぎがママをおむかえにきたところ" });
const w2 = work("w2", "2026-05-08");
const w3 = work("w3", "2026-04-10");

function setup(current: Work, siblings = [w1, w2, w3]) {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<WorkDetail work={current} siblings={siblings} context="room" profiles={[hana, sota]} onChanged={onChanged} />);
  return { onChanged };
}

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.getPhotoUrls.mockResolvedValue(new Map([["u/w1.jpg", "https://example.com/w1-large.jpg"]]));
  mocks.updateWork.mockResolvedValue(undefined);
  mocks.trashWork.mockResolvedValue(undefined);
  mocks.listWorkPhotos.mockResolvedValue([]);
});
afterEach(cleanup);

describe("WorkDetail", () => {
  it("「写真を直す」で写真の直しを開き、やめると詳細へ戻る", async () => {
    setup(w1);
    fireEvent.click(screen.getByRole("button", { name: /写真を直す/ }));
    expect(screen.getByRole("heading", { name: "写真を直す" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.getByRole("heading", { name: "『ママとうさぎ』" })).toBeTruthy();
  });

  it("額に入れた大きな写真と、キャプション(作者・年齢・制作日・種類・部屋・メモ)を出す", async () => {
    setup(w1);
    expect(await screen.findByRole("img", { name: "ママとうさぎ" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "ママとうさぎ" }).getAttribute("src")).toBe("https://example.com/w1-large.jpg");
    expect(screen.getByRole("heading", { name: "『ママとうさぎ』" })).toBeTruthy();
    expect(screen.getByText("はな(5歳3か月)")).toBeTruthy();
    expect(screen.getByText("2026年11月20日")).toBeTruthy();
    expect(screen.getByText("年中の部屋")).toBeTruthy();
    expect(screen.getByText("うさぎがママをおむかえにきたところ")).toBeTruthy();
  });

  it("前後の作品へ移れる(端では押せない)", () => {
    setup(w1);
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect((screen.getByRole("button", { name: "← 前の作品" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "次の作品 →" }));
    expect(mocks.replace).toHaveBeenCalledWith("/work?id=w2&from=room");
  });

  it("左右のスワイプでも前後の作品へ移れる", () => {
    setup(w2);
    const stage = screen.getByText("読み込んでいます…").closest("div.grid")!;
    fireEvent.touchStart(stage, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 100 }] });
    expect(mocks.replace).toHaveBeenLastCalledWith("/work?id=w3&from=room");
    fireEvent.touchStart(stage, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 300 }] });
    expect(mocks.replace).toHaveBeenLastCalledWith("/work?id=w1&from=room");
  });

  it("額縁・お気に入りは、その場で保存して一覧を読み直す", async () => {
    const { onChanged } = setup(w1);
    fireEvent.click(screen.getByRole("button", { name: "金" }));
    await waitFor(() => expect(mocks.updateWork).toHaveBeenCalledWith("w1", { frame: "gold" }));
    fireEvent.click(screen.getByRole("button", { name: /をお気に入り$/ }));
    await waitFor(() => expect(mocks.updateWork).toHaveBeenCalledWith("w1", { isFeatured: true }));
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("情報を直して保存できる(作者・タイトル・種類)", async () => {
    setup(w1);
    fireEvent.click(screen.getByRole("button", { name: /情報を直す/ }));
    fireEvent.click(screen.getByRole("button", { name: "そうた" }));
    fireEvent.change(screen.getByLabelText("タイトル"), { target: { value: "ママとうさぎさん" } });
    fireEvent.click(screen.getByRole("button", { name: "工作" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(mocks.updateWork).toHaveBeenCalledWith("w1", {
        childId: "c2",
        madeOn: "2026-11-20",
        title: "ママとうさぎさん",
        kind: "craft",
        memo: "うさぎがママをおむかえにきたところ",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "保存" })).toBeNull());
  });

  it("未来の制作日では保存しない", async () => {
    setup(w1);
    fireEvent.click(screen.getByRole("button", { name: /情報を直す/ }));
    fireEvent.change(screen.getByLabelText("制作日"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("制作日に未来の日付は入れられません")).toBeTruthy();
    expect(mocks.updateWork).not.toHaveBeenCalled();
  });

  it("削除は確認の後に行い、次の作品へ移ってから一覧を読み直す", async () => {
    const { onChanged } = setup(w1);
    fireEvent.click(screen.getByRole("button", { name: "この作品をゴミ箱に入れる" }));
    expect(mocks.trashWork).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "ゴミ箱に入れる" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.trashWork).toHaveBeenCalledWith(w1.id);
    expect(mocks.replace).toHaveBeenCalledWith("/work?id=w2&from=room");
  });

  it("最後の1点を削除したら、美術館へ戻る", async () => {
    setup(w1, [w1]);
    fireEvent.click(screen.getByRole("button", { name: "この作品をゴミ箱に入れる" }));
    fireEvent.click(screen.getByRole("button", { name: "ゴミ箱に入れる" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
  });

  it("削除に失敗したら、その画面のままエラーを伝える", async () => {
    mocks.trashWork.mockRejectedValue(new Error("network"));
    setup(w1);
    fireEvent.click(screen.getByRole("button", { name: "この作品をゴミ箱に入れる" }));
    fireEvent.click(screen.getByRole("button", { name: "ゴミ箱に入れる" }));
    expect(await screen.findByText(/ゴミ箱に入れられませんでした/)).toBeTruthy();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
