import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withBuiltins } from "@/lib/builtins";
import type { Log, Recipe } from "@/lib/recipes";

const book = vi.hoisted(() => ({
  loading: false,
  signedIn: true,
  recipes: [] as Recipe[],
  logs: [] as Log[],
  error: null as string | null,
  loadFailed: false,
  reload: (() => Promise.resolve()) as () => Promise<void>,
}));

vi.mock("@/lib/useCookbook", () => ({ useCookbook: () => book }));
vi.mock("@/lib/usePhotoUrls", () => ({ usePhotoUrls: () => new Map() }));
vi.mock("@/lib/releaseSeen", () => ({ useLastSeenVersion: () => "9.9.9" }));

import Zukan from "./page";

let seq = 0;
function log(recipeId: string, over: Partial<Log> = {}): Log {
  seq += 1;
  return { id: `l${seq}`, recipeId, version: 1, madeOn: "2026-12-01", ratings: {}, reactions: {}, photoPath: null, createdAt: `2026-12-01T00:00:${String(seq).padStart(2, "0")}Z`, ...over };
}

function cardNames() {
  return within(screen.getByRole("list"))
    .getAllByRole("link")
    .map((a) => a.querySelector("b")?.textContent);
}

beforeEach(() => {
  // 並び順・検索語は sessionStorage に覚える(#643)。テストごとに消す。
  window.sessionStorage.clear();
  book.loading = false;
  book.signedIn = true;
  book.recipes = withBuiltins([]);
  book.logs = [];
  book.error = null;
  book.loadFailed = false;
  book.reload = vi.fn(() => Promise.resolve());
});
afterEach(cleanup);

describe("図鑑", () => {
  it("未ログインなら、ログインへ案内する", () => {
    book.signedIn = false;
    render(<Zukan />);
    expect(screen.getByRole("link", { name: "ログインする" })).toBeTruthy();
  });

  it("はじめの20品と「次の一品」(No.021)を並べる", () => {
    render(<Zukan />);
    const names = cardNames();
    expect(names).toHaveLength(21);
    expect(names[0]).toBe("肉じゃが");
    expect(names.at(-1)).toBe("次の一品");
    expect(screen.getByText("No.021")).toBeTruthy();
    expect(screen.getAllByText("まだ記録なし")).toHaveLength(20);
  });

  it("よく作る順が初期の並びで、レベル(また作るの回数)と回数を出し、レベル3で金色", () => {
    book.logs = [log("builtin:curry"), ...[1, 2, 3].map(() => log("builtin:udon", { ratings: { u1: "again" } }))];
    render(<Zukan />);
    expect(cardNames().slice(0, 2)).toEqual(["うどん", "カレーライス"]);
    const udon = screen.getByRole("link", { name: /うどん/ });
    expect(udon.textContent).toContain("Lv.3 ★★★・3回");
    expect(udon.getAttribute("data-gold")).toBe("true");
    expect(screen.getByRole("link", { name: /カレーライス/ }).textContent).toContain("1回");
  });

  it("番号順に並べ替えられる", () => {
    book.logs = [log("builtin:udon")];
    render(<Zukan />);
    fireEvent.click(screen.getByRole("button", { name: "番号順" }));
    expect(cardNames()[0]).toBe("肉じゃが");
  });

  it("🔍で料理名を探せ、見つからなければその名前でふやせる", () => {
    render(<Zukan />);
    fireEvent.click(screen.getByRole("button", { name: "料理名でさがす" }));
    fireEvent.change(screen.getByLabelText("料理名"), { target: { value: "はんばーぐ" } });
    expect(cardNames()).toEqual(["ハンバーグ"]);
    fireEvent.change(screen.getByLabelText("料理名"), { target: { value: "筑前煮" } });
    expect(screen.getByRole("link", { name: "「筑前煮」をふやす" }).getAttribute("href")).toBe(`/edit?name=${encodeURIComponent("筑前煮")}`);
  });

  it("隠した料理は出さず、「隠した料理(n)を見る」で出せる", () => {
    book.recipes = book.recipes.map((r) => (r.name === "うどん" ? { ...r, hidden: true } : r));
    render(<Zukan />);
    expect(cardNames()).not.toContain("うどん");
    fireEvent.click(screen.getByRole("button", { name: "隠した料理(1)を見る" }));
    expect(cardNames()).toContain("うどん");
  });

  it("一度読めたあとに読み込みに失敗したら、図鑑を出したまま知らせ、読み直せる", () => {
    book.error = "レシピの読み込みに失敗しました";
    render(<Zukan />);
    expect(screen.getByRole("alert").textContent).toContain("レシピの読み込みに失敗しました");
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeTruthy();
    expect(cardNames().length).toBeGreaterThan(0);
  });

  it("まだ一度も読めずに失敗したら、はじめの料理を「まだ記録なし」で並べず、読み直しだけを出す(#529)", () => {
    book.error = "レシピの読み込みに失敗しました";
    book.loadFailed = true;
    render(<Zukan />);
    expect(screen.queryByText("まだ記録なし")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(book.reload).toHaveBeenCalled();
  });
});

// 図鑑の「？」から、Lv. と回数の違いと、金色になる条件を読める(#595)。
describe("図鑑のレベルの説明", () => {
  it("「レベルの説明」を押すと、Lv. と回数の違いと金色の条件を出す", () => {
    render(<Zukan />);
    const help = screen.getByRole("button", { name: "レベルの説明" });
    expect(help.className).toContain("min-h-11");
    expect(help.className).toContain("min-w-11");
    expect(help.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(help);
    expect(help.getAttribute("aria-expanded")).toBe("true");
    const text = document.getElementById("zukan-level-help")?.textContent ?? "";
    expect(text).toContain("「また作る」を付けた回数");
    expect(text).toContain("Lv.3 になると金色");
    expect(text).toContain("作った回数");
  });
});

describe("図鑑の条件の保持(#643)", () => {
  it("並び順と検索語を覚え、開き直しても同じ条件で出る。検索欄も開いた状態", () => {
    const first = render(<Zukan />);
    fireEvent.click(screen.getByRole("button", { name: "番号順" }));
    fireEvent.click(screen.getByRole("button", { name: "料理名でさがす" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "肉" } });
    first.unmount();
    render(<Zukan />);
    expect(screen.getByRole("button", { name: "番号順" }).getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("肉");
  });

  it("保存された値が不正でも落ちず、初期値に戻る", () => {
    window.sessionStorage.setItem("gohan-note:zukan:order", "bogus");
    render(<Zukan />);
    expect(screen.getByRole("button", { name: "よく作る順" }).getAttribute("aria-pressed")).toBe("true");
  });
});
