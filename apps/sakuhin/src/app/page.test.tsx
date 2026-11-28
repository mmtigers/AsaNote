import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChildProfile } from "@/lib/db/childProfiles";
import type { Work } from "@/lib/db/works";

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
  useWorks: () => ({ works: state.works, thumbUrls: new Map([["u/w1_thumb.jpg", "https://example.com/w1.jpg"]]), error: null }),
}));
vi.mock("@/lib/selectedChild", () => ({
  useSelectedChildId: () => state.selected,
  setSelectedChildId: (id: string) => {
    state.selected = id;
  },
}));
vi.mock("@/lib/today", () => ({ todayString: () => "2026-11-28" }));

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
    frame: "auto",
    isFeatured: false,
    keepOriginal: false,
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
    work("w1", "c1", "2026-11-20", { keepOriginal: true }),
    work("w2", "c1", "2026-05-08"),
    work("w3", "c1", "2025-09-20"),
    work("w4", "c2", "2026-10-01"),
  ];
  state.signedIn = true;
  state.selected = null;
});
afterEach(cleanup);

describe("ホーム(美術館)", () => {
  it("最初の子どもの館を開き、いちばん新しい年度の部屋の作品を並べる", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: "はなちゃん美術館" })).toBeTruthy();
    const rooms = within(screen.getByRole("group", { name: "部屋" }));
    expect(rooms.getByRole("button", { name: /年中の部屋/ }).getAttribute("aria-pressed")).toBe("true");
    expect(rooms.getByRole("button", { name: /年少の部屋/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: "ママとうさぎ" }).getAttribute("src")).toBe("https://example.com/w1.jpg");
    // 2026年度の2点(w1・w2)だけ。w2 はタイトルが無いので「無題」、写真の URL が無いので枠だけ
    expect(screen.getByText("無題")).toBeTruthy();
    expect(screen.getByLabelText("無題(写真を読み込めませんでした)")).toBeTruthy();
  });

  it("部屋を切り替えると、その年度の作品になる。実物保管で絞り込める", () => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /年少の部屋/ }));
    expect(screen.getByText("2025年度 ・ 新しい順")).toBeTruthy();
    expect(screen.queryByText("ママとうさぎ")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^実物保管/ }));
    expect(screen.getByText("実物も手元に残している作品")).toBeTruthy();
    expect(screen.getByText("ママとうさぎ")).toBeTruthy();
  });

  it("件数(収蔵した作品・今月・実物保管)を出す", () => {
    render(<Home />);
    const stats = screen.getByText("収蔵した作品").parentElement!.parentElement!;
    expect(stats.textContent).toContain("3収蔵した作品");
    expect(stats.textContent).toContain("1今月");
    expect(stats.textContent).toContain("1実物保管");
  });

  it("子どもを切り替えると、その子の館になる(館の名前を設定していればそれを使う)", () => {
    const { rerender } = render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "そうた" }));
    rerender(<Home />);
    expect(screen.getByRole("heading", { name: "SOTA MUSEUM" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /2026年度の部屋/ })).toBeTruthy();
  });

  it("作品がまだ無い館では、収蔵への案内を出す", () => {
    state.works = [];
    render(<Home />);
    expect(screen.getByText("まだ作品がありません。「収蔵する」から、最初の作品を飾りましょう。")).toBeTruthy();
    expect(screen.getByRole("link", { name: /作品を収蔵する/ }).getAttribute("href")).toBe("/collect");
  });

  it("お子さまがいなければ、登録への案内を出す", () => {
    state.profiles = [];
    render(<Home />);
    expect(screen.getByRole("link", { name: "お子さまを登録する" }).getAttribute("href")).toBe("/group");
  });
});
