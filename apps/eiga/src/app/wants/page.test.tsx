import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KIDS, TODAY, mkMovie } from "@/lib/fixtures";
import type { WithFilter } from "@/lib/movies";

const state = vi.hoisted(() => ({ eiga: {} as Record<string, unknown>, wantWith: "me" as WithFilter }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => state.eiga }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ open: vi.fn(), wantWith: state.wantWith, setWantWith: vi.fn(), wantGenre: "all", setWantGenre: vi.fn() }) }));
vi.mock("@/components/Screen", () => ({ Screen: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/MovieRow", () => ({ MovieRow: ({ movie }: { movie: { title: string } }) => <div>{movie.title}</div> }));

import WantsPage from "./page";

afterEach(cleanup);

const show = (wantWith: WithFilter, o: { inGroup: boolean; kids: typeof KIDS; recommend?: boolean }) => {
  state.wantWith = wantWith;
  state.eiga = { data: { movies: [mkMovie("1", { title: "映画A", recommendFamily: !!o.recommend })], watches: [], rank: [] }, children: o.kids, inGroup: o.inGroup, today: TODAY };
  render(<WantsPage />);
};

describe("観たいの「誰と」の理由の行(#608)", () => {
  it("家族グループに入っていない「夫婦で」は、理由と家族の設定への入口を出す", () => {
    show("couple", { inGroup: false, kids: KIDS });
    expect(screen.getByText(/家族グループに入って/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "家族の設定へ" }).getAttribute("href")).toBe("/settings/family");
  });

  it("家族グループに入っていて0件の「夫婦で」は、オススメの付け方を出す", () => {
    show("couple", { inGroup: true, kids: KIDS });
    expect(screen.getByText(/「家族にもオススメ」をオンにすると出ます/)).toBeTruthy();
  });

  it("お子さま未登録の「家族で」は、全件を出している理由とお子さまの設定への入口を出す", () => {
    show("family", { inGroup: true, kids: [] });
    expect(screen.getByText(/すべての観たい映画を出しています/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "お子さまの設定へ" }).getAttribute("href")).toBe("/settings/children");
    expect(screen.getByText("映画A")).toBeTruthy();
  });

  it("条件を満たしているときは理由の行を出さない", () => {
    show("couple", { inGroup: true, kids: KIDS, recommend: true });
    expect(screen.queryByText(/家族グループ|オンにすると|お子さまが登録/)).toBeNull();
    expect(screen.getByText("映画A")).toBeTruthy();
  });
});

describe("絞り込みの行の名前(#612)", () => {
  it("チップの群が、項目名の付いたまとまりとして読まれる", () => {
    show("me", { inGroup: true, kids: KIDS });
    expect(screen.getByRole("group", { name: "誰と" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "ジャンル" })).toBeTruthy();
  });
});
