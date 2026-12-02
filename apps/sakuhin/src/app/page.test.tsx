import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChildProfile } from "@/lib/db/childProfiles";
import type { Work } from "@/lib/db/works";

const mocks = vi.hoisted(() => ({ reload: vi.fn(async () => {}), updateWork: vi.fn(async () => {}) }));
vi.mock("@/lib/db/works", async (orig) => ({ ...(await orig<typeof import("@/lib/db/works")>()), updateWork: mocks.updateWork }));

const state = vi.hoisted(() => ({
  profiles: null as ChildProfile[] | null,
  works: null as Work[] | null,
  signedIn: true,
  selected: null as string | null,
}));
vi.mock("@/lib/useChildProfiles", () => ({
  useChildProfiles: () => ({ profiles: state.profiles, error: null, authLoading: false, signedIn: state.signedIn }),
}));
vi.mock("@/lib/useWorks", () => ({
  useWorks: () => ({ works: state.works, thumbUrls: new Map([["u/w1_thumb.jpg", "https://example.com/w1.jpg"]]), error: null, reload: mocks.reload }),
}));
vi.mock("@/lib/selectedChild", () => ({
  useSelectedChildId: () => state.selected,
  setSelectedChildId: (id: string) => {
    state.selected = id;
  },
}));
vi.mock("@/lib/today", () => ({ todayString: () => "2026-11-28" }));

import { resetMuseumEntered } from "@/lib/museumEntry";
import Home from "./page";

const hana: ChildProfile = { id: "c1", name: "はな", created_by: "me", created_at: "x", birth_date: "2021-08-20", museum_name: null };
const sota: ChildProfile = { id: "c2", name: "そうた", created_by: "me", created_at: "y", birth_date: null, museum_name: "SOTA MUSEUM" };

function work(id: string, childId: string, madeOn: string, extra: Partial<Work> = {}): Work {
  return {
    id,
    childId,
    createdBy: "me",
    madeOn,
    title: id === "w1" ? "ママとうさぎ" : "",
    kind: "drawing",
    memo: "",
    frame: "copper",
    isFeatured: false,
    imagePath: `u/${id}.jpg`,
    thumbPath: `u/${id}_thumb.jpg`,
    width: 600,
    height: 800,
    createdAt: `${madeOn}T00:00:00Z`,
    ...extra,
  };
}

beforeEach(() => {
  state.profiles = [hana, sota];
  state.works = [
    work("w1", "c1", "2026-11-20", { isFeatured: true }),
    work("w2", "c1", "2026-05-08"),
    work("w3", "c1", "2025-09-20"),
    work("w4", "c2", "2026-10-01"),
  ];
  state.signedIn = true;
  state.selected = null;
  resetMuseumEntered();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ホーム(美術館)", () => {
  it("最初の子どもの館を開き、いちばん新しい年度の部屋の作品を並べる", () => {
    render(<Home />);
    // 「〇〇の美術館」のカードは出さない(タイトルは、ヘッダーの「さくひんノート 〜我が家の美術館〜」)。
    expect(screen.queryByText("はなの美術館")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("〜我が家の美術館〜");
    const rooms = within(screen.getByRole("group", { name: "部屋" }));
    expect(rooms.getByRole("button", { name: /年中の部屋/ }).getAttribute("aria-pressed")).toBe("true");
    expect(rooms.getByRole("button", { name: /年少の部屋/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: "ママとうさぎ" }).getAttribute("src")).toBe("https://example.com/w1.jpg");
    // 2026年度の2点(w1・w2)だけ。w2 はタイトルが無いので「無題」、写真の URL が無いので枠だけ
    expect(screen.getByText("無題")).toBeTruthy();
    expect(screen.getByLabelText("無題(写真を読み込めませんでした)")).toBeTruthy();
  });

  it("部屋を切り替えると、その年度の作品になる。お気に入りで絞り込める", () => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /年少の部屋/ }));
    expect(screen.getByText("2025年度 ・ 新しい順")).toBeTruthy();
    expect(screen.queryByText("ママとうさぎ")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^⭐ お気に入り/ }));
    expect(screen.getByText("お気に入りの作品 ・ 新しい順")).toBeTruthy();
    expect(screen.getByText("ママとうさぎ")).toBeTruthy();
  });

  it("〜おうちの美術館〜 と、件数(収蔵した作品・今月・お気に入り)は出さない", () => {
    render(<Home />);
    expect(screen.queryByText("〜おうちの美術館〜")).toBeNull();
    expect(screen.queryByText("収蔵した作品")).toBeNull();
    expect(screen.queryByText("今月")).toBeNull();
    expect(screen.queryByText("更新履歴", { exact: false })).toBeNull();
  });

  it("額縁の右上の☆で、お気に入りをオン・オフできる(作品は開かない)", async () => {
    render(<Home />);
    // 2026年度の部屋の作品(w1・w2)それぞれに☆がある。w1 はオン。
    const star = screen.getAllByRole("button", { name: "お気に入り" })[0]!;
    expect(star.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(star);
    await waitFor(() => expect(mocks.updateWork).toHaveBeenCalledWith("w1", { isFeatured: false }));
    expect(mocks.reload).toHaveBeenCalled();
  });

  it("子どもを切り替えると、その子の部屋(年度)になる。館の名前のカードは出さない", () => {
    const { rerender } = render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "そうた" }));
    rerender(<Home />);
    expect(screen.queryByText("SOTA MUSEUM")).toBeNull();
    expect(screen.getByRole("button", { name: /2026年度の部屋/ })).toBeTruthy();
  });

  it("「古い順」で並べ替えられる(部屋の中の順序が逆になる)", () => {
    state.works = [
      work("w1", "c1", "2026-11-20", { title: "あたらしい" }),
      work("w2", "c1", "2026-05-08", { title: "ふるい" }),
    ];
    render(<Home />);
    const titles = () => screen.getAllByRole("link").map((a) => a.textContent ?? "").filter((t) => t.includes("あたらしい") || t.includes("ふるい"));
    expect(titles()[0]).toContain("あたらしい");
    fireEvent.click(screen.getByRole("button", { name: "古い順" }));
    expect(titles()[0]).toContain("ふるい");
    expect(screen.getByText("2026年度 ・ 古い順")).toBeTruthy();
  });

  it("額縁で絞り込める。もう一度押すと解除される。部屋を替えても指定は残る", () => {
    state.works = [
      work("w1", "c1", "2026-11-20", { title: "どう", frame: "copper" }),
      work("w2", "c1", "2026-05-08", { title: "きん", frame: "gold" }),
      work("w3", "c1", "2025-09-20", { title: "きんの2", frame: "gold" }),
    ];
    render(<Home />);
    const frames = within(screen.getByRole("group", { name: "額縁で絞り込む" }));
    fireEvent.click(frames.getByRole("button", { name: "金" }));
    expect(screen.queryByText("どう")).toBeNull();
    expect(screen.getByText("きん")).toBeTruthy();
    expect(screen.getByText("2026年度 ・ 新しい順 ・ 金の額縁")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /年少の部屋/ }));
    expect(screen.getByText("きんの2")).toBeTruthy();

    fireEvent.click(frames.getByRole("button", { name: "銀" }));
    expect(screen.getByText("銀の額縁の作品は、ここにはありません。")).toBeTruthy();
    fireEvent.click(frames.getByRole("button", { name: "銀" }));
    expect(frames.getByRole("button", { name: "額縁: すべて" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("作品がまだ無い館では、収蔵への案内を出す", () => {
    state.works = [];
    render(<Home />);
    expect(screen.getByText("まだ作品がありません。下の「収蔵する」から、最初の作品を飾りましょう。")).toBeTruthy();
  });

  it("お子さまがいなければ、登録への案内を出す", () => {
    state.profiles = [];
    render(<Home />);
    expect(screen.getByRole("link", { name: "お子さまを登録する" }).getAttribute("href")).toBe("/settings/children");
  });

  describe("扉の演出", () => {
    it("館に入った最初の1回は、扉(full)が出る。タップすると消える", () => {
      render(<Home />);
      const door = screen.getByTestId("museum-door");
      expect(door.getAttribute("data-variant")).toBe("full");
      fireEvent.pointerDown(door);
      expect(screen.queryByTestId("museum-door")).toBeNull();
    });

    it("一定時間で自動的に消える", () => {
      vi.useFakeTimers();
      render(<Home />);
      expect(screen.getByTestId("museum-door")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(screen.queryByTestId("museum-door")).toBeNull();
    });

    it("同じ画面を開き直しても(下のタブで戻る)、2回目からは出ない", () => {
      const first = render(<Home />);
      expect(screen.getByTestId("museum-door")).toBeTruthy();
      first.unmount();
      render(<Home />);
      expect(screen.queryByTestId("museum-door")).toBeNull();
    });

    it("子どもを切り替えると full、部屋を切り替えると short の扉が出る", () => {
      render(<Home />);
      fireEvent.pointerDown(screen.getByTestId("museum-door"));
      fireEvent.click(within(screen.getByRole("group", { name: "部屋" })).getByRole("button", { name: "⭐ お気に入り" }));
      expect(screen.getByTestId("museum-door").getAttribute("data-variant")).toBe("short");
      fireEvent.pointerDown(screen.getByTestId("museum-door"));
      fireEvent.click(screen.getByRole("button", { name: "そうた" }));
      expect(screen.getByTestId("museum-door").getAttribute("data-variant")).toBe("full");
    });
  });
});
