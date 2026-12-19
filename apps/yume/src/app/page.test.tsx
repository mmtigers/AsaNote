import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNDECIDED, type AgePerson, type Dream } from "@/lib/dreams";

const board = vi.hoisted(() => ({
  loading: false,
  signedIn: false,
  me: "u-mama",
  dreams: [] as Dream[],
  people: [] as AgePerson[],
  names: new Map<string, string>(),
  today: "2026-12-05",
  currentYear: 2026,
  error: null as string | null,
  reload: () => Promise.resolve(),
}));
vi.mock("@/lib/useDreamBoard", () => ({ useDreamBoard: () => board }));

import Home from "./page";

function dream(patch: Partial<Dream>): Dream {
  return {
    id: "d",
    createdBy: "u-mama",
    title: "ゆめ",
    memo: "",
    label: "family",
    when: UNDECIDED,
    color: null,
    emoji: null,
    fulfilledOn: null,
    fulfilledNote: null,
    createdAt: "2026-01-01T00:00:00Z",
    ...patch,
  };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  // 「誰の夢か」は sessionStorage に覚える(#550)。テストごとに消す。
  window.sessionStorage.clear();
  Object.assign(board, { loading: false, signedIn: false, dreams: [], people: [], names: new Map(), error: null });
});

describe("ホーム", () => {
  it("名前と、更新履歴への案内を出す", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: /ゆめノート/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /更新しました/ }).getAttribute("href")).toBe("/updates");
  });

  it("未ログインなら、ログインへの案内を出す", () => {
    render(<Home />);
    expect(screen.getByRole("link", { name: "ログインする" }).getAttribute("href")).toBe("/login");
  });

  it("読み込み中は、ログインの案内も空も出さない", () => {
    board.loading = true;
    render(<Home />);
    expect(screen.queryByRole("link", { name: "ログインする" })).toBeNull();
    expect(screen.queryByRole("group", { name: "ゆめの空" })).toBeNull();
  });

  it("ゆめが1件もなければ、下のタブの「足す」へ案内する(絞り込みは出さない)", () => {
    board.signedIn = true;
    render(<Home />);
    expect(screen.getByText(/まだゆめがありません/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "誰の夢か" })).toBeNull();
  });

  it("空に風船、地面に時期の無いゆめ、下に時期の区切りの見出しで並べる", () => {
    board.signedIn = true;
    board.people = [{ kind: "child", id: "c1", name: "もも", birthYear: 2020, currentAge: 6 }];
    board.dreams = [
      dream({ id: "a", title: "水族館", when: { ...UNDECIDED, kind: "year", year: 2026 } }),
      dream({ id: "b", title: "ディズニー", when: { ...UNDECIDED, kind: "age", age: 8, childId: "c1" } }),
      dream({ id: "c", title: "食洗機", when: { ...UNDECIDED, kind: "trigger", trigger: "ボーナスが入ったら" } }),
      dream({ id: "d", title: "キャンプ", fulfilledOn: "2026-08-10", fulfilledNote: "楽しかった" }),
    ];
    render(<Home />);
    const sky = screen.getByRole("group", { name: "ゆめの空" });
    expect(within(sky).getByRole("link", { name: "水族館" }).getAttribute("href")).toBe("/item?id=a");
    expect(within(sky).getByRole("link", { name: "食洗機" })).toBeTruthy();
    expect(within(sky).queryByRole("link", { name: "キャンプ" })).toBeNull();
    expect(within(sky).getByText(/叶った星 ⭐ 1こ/)).toBeTruthy();

    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "今年まで〜2026年",
      "2〜5年後2028〜2031年",
      "きっかけ待ち",
    ]);
    expect(screen.getByText("ももが8歳 → 2028年ごろ")).toBeTruthy();
    expect(screen.getByText("叶ったこと")).toBeTruthy();
  });

  it("「誰の夢か」で絞り込むと、空とリストの両方に効く", () => {
    board.signedIn = true;
    board.dreams = [
      dream({ id: "a", title: "ハワイ", when: { ...UNDECIDED, kind: "year", year: 2030 } }),
      dream({ id: "b", title: "スペイン", label: "couple", when: { ...UNDECIDED, kind: "year", year: 2040 } }),
    ];
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "夫婦" }));
    expect(screen.getByRole("button", { name: "夫婦" }).getAttribute("aria-pressed")).toBe("true");
    // 選んでいる絞り込みは、塗り色に加えて枠線でも分かる(#528)。
    expect(screen.getByRole("button", { name: "夫婦" }).className).toContain("aria-pressed:border-[var(--ink)]");
    expect(screen.queryAllByRole("link", { name: /ハワイ/ })).toHaveLength(0);
    expect(screen.getAllByRole("link", { name: /スペイン/ })).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "自分" }));
    expect(screen.getByText("「自分」のゆめは、まだありません。")).toBeTruthy();
  });

  it("「誰の夢か」を選んでゆめを開き、戻ってくると、同じ絞り込みで一覧が出る(#550)", () => {
    board.signedIn = true;
    board.dreams = [
      dream({ id: "a", title: "ハワイ", when: { ...UNDECIDED, kind: "year", year: 2030 } }),
      dream({ id: "b", title: "スペイン", label: "couple", when: { ...UNDECIDED, kind: "year", year: 2040 } }),
    ];
    const first = render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "夫婦" }));
    // ゆめの画面へ移ると、ホームの画面は作り直される(戻ったら新しく描く)。
    first.unmount();
    render(<Home />);
    expect(screen.getByRole("button", { name: "夫婦" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryAllByRole("link", { name: /ハワイ/ })).toHaveLength(0);

    // 「すべて」に戻すと、覚えた条件も消す(次に開いたときも「すべて」)。
    fireEvent.click(screen.getByRole("button", { name: "すべて" }));
    expect(window.sessionStorage.getItem("yume-note:home:filter")).toBeNull();
  });

  it("読み込みに失敗したら知らせる", () => {
    board.signedIn = true;
    board.error = "ゆめの読み込みに失敗しました";
    render(<Home />);
    expect(screen.getByRole("alert").textContent).toBe("ゆめの読み込みに失敗しました");
    expect(screen.queryByText(/まだゆめがありません/)).toBeNull();
  });
});
