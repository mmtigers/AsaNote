// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomNav, isBottomNavItemActive } from "./BottomNav";
import { ToastProvider } from "./Toast";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

const items = [
  { href: "/", label: "記録する", icon: "📝", primary: true },
  { href: "/timeline", label: "これまで", icon: "📅" },
  { href: "/group", label: "共有", icon: "👨‍👩‍👧" },
] as const;

// jsdomは実際の画面遷移を実装していないため、リンクの既定動作だけ止めておく。
function preventNavigation(e: Event) {
  e.preventDefault();
}

beforeEach(() => {
  pathname.value = "/";
  document.addEventListener("click", preventNavigation);
});

afterEach(() => {
  document.removeEventListener("click", preventNavigation);
  cleanup();
});

describe("BottomNav", () => {
  it("渡された項目をすべてリンクとして表示し、ナビに名前を付ける", () => {
    render(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.getByRole("navigation", { name: "メインメニュー" })).toBeTruthy();
    for (const item of items) {
      expect(screen.getByRole("link", { name: new RegExp(item.label) }).getAttribute("href")).toBe(item.href);
    }
  });

  it("現在地のタブだけ強調し、aria-current を付ける", () => {
    pathname.value = "/timeline";
    render(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    const current = screen.getByRole("link", { name: /これまで/ });
    expect(current.className).toContain("font-semibold");
    expect(current.getAttribute("aria-current")).toBe("page");
    const other = screen.getByRole("link", { name: /共有/ });
    expect(other.className).not.toContain("font-semibold");
    expect(other.getAttribute("aria-current")).toBeNull();
  });

  it("入力途中の記録があるときだけ、ホームのタブに読み上げ用の文言を出す", () => {
    const { rerender } = render(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.queryByText("(入力途中の記録があります)")).toBeNull();
    rerender(<BottomNav items={items} hasDraft onHomeReselect={vi.fn()} />);
    expect(screen.getByRole("link", { name: /記録する/ }).textContent).toContain("(入力途中の記録があります)");
    expect(screen.getByRole("link", { name: /これまで/ }).textContent).not.toContain("入力途中");
  });

  it("ホームにいるときのホームのタブだけ、onHomeReselect を呼ぶ", () => {
    const onHomeReselect = vi.fn();
    render(<BottomNav items={items} hasDraft={false} onHomeReselect={onHomeReselect} />);
    fireEvent.click(screen.getByRole("link", { name: /これまで/ }));
    expect(onHomeReselect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: /記録する/ }));
    expect(onHomeReselect).toHaveBeenCalledTimes(1);
  });

  it("primary を付けた項目(記録する)だけを丸いボタンにし、表示はアプリが渡した並び順のまま", () => {
    const centered = [items[1], items[0], items[2]];
    render(<BottomNav items={centered} hasDraft={false} onHomeReselect={vi.fn()} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/timeline", "/", "/group"]);
    expect(screen.getAllByTestId("bottom-nav-primary")).toHaveLength(1);
    const primary = screen.getByTestId("bottom-nav-primary");
    expect(primary.closest("a")?.getAttribute("href")).toBe("/");
    expect(primary.className).toContain("rounded-full");
  });

  it("primary を付けた項目が無ければ、丸いボタンは出さない(かざるノートのように / が普通のタブのアプリ)", () => {
    const plain = items.map(({ href, label, icon }) => ({ href, label, icon }));
    render(<BottomNav items={plain} hasDraft onHomeReselect={vi.fn()} />);
    expect(screen.queryByTestId("bottom-nav-primary")).toBeNull();
    // 入力途中の印は、丸いボタンが無くてもホームのタブに付く。
    expect(screen.getByRole("link", { name: /記録する/ }).querySelector(".absolute")).toBeTruthy();
  });

  it("matchPrefix の項目は、下の画面にいるときも選ばれた状態にする(ほかの項目は完全一致のまま)", () => {
    const withSettings = [...items, { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true }];
    pathname.value = "/settings/family";
    render(<BottomNav items={withSettings} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.getByRole("link", { name: /設定/ }).getAttribute("aria-current")).toBe("page");
    cleanup();
    pathname.value = "/timeline/x";
    render(<BottomNav items={withSettings} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.getByRole("link", { name: /これまで/ }).getAttribute("aria-current")).toBeNull();
  });

  it("記録画面にいるときだけ、丸いボタンに輪を付ける", () => {
    const { rerender } = render(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.getByTestId("bottom-nav-primary").className).toContain("outline-2");
    pathname.value = "/timeline";
    rerender(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(screen.getByTestId("bottom-nav-primary").className).not.toContain("outline-2");
  });

  it("入力途中の記録があるとき、印は丸いボタンに付く", () => {
    render(<BottomNav items={items} hasDraft onHomeReselect={vi.fn()} />);
    expect(screen.getByTestId("bottom-nav-primary").querySelector(".rounded-full.absolute, .absolute.rounded-full")).toBeTruthy();
  });

  it("他の画面にいるときのホームのタブは、onHomeReselect を呼ばない", () => {
    pathname.value = "/timeline";
    const onHomeReselect = vi.fn();
    render(<BottomNav items={items} hasDraft={false} onHomeReselect={onHomeReselect} />);
    fireEvent.click(screen.getByRole("link", { name: /記録する/ }));
    expect(onHomeReselect).not.toHaveBeenCalled();
  });

  it("alsoActive のパスとその下の画面では、そのタブを選ばれた状態にする(#535)", () => {
    const withSettings = [
      { href: "/log", label: "これまで", icon: "📖", matchPrefix: true, alsoActive: ["/drink"] },
      ...items,
      { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/updates"] },
    ];
    const current = () => screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page").map((l) => l.textContent);

    pathname.value = "/updates";
    render(<BottomNav items={withSettings} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(current()).toEqual(["⚙️設定"]);
    cleanup();

    pathname.value = "/drink/abc";
    render(<BottomNav items={withSettings} hasDraft={false} onHomeReselect={vi.fn()} />);
    expect(current()).toEqual(["📖これまで"]);
    cleanup();

    // 名前の先頭が同じだけの別の画面(/drinks・/updates-x)は含めない。
    for (const other of ["/drinks", "/updates-x"]) {
      pathname.value = other;
      render(<BottomNav items={withSettings} hasDraft={false} onHomeReselect={vi.fn()} />);
      expect(current()).toEqual([]);
      cleanup();
    }
  });

  it("isBottomNavItemActive: 完全一致・matchPrefix・alsoActive の判定", () => {
    const item = { href: "/settings", label: "設定", icon: "⚙️", matchPrefix: true, alsoActive: ["/export", "/updates"] };
    expect(isBottomNavItemActive(item, "/settings")).toBe(true);
    expect(isBottomNavItemActive(item, "/settings/data")).toBe(true);
    expect(isBottomNavItemActive(item, "/export")).toBe(true);
    expect(isBottomNavItemActive(item, "/updates")).toBe(true);
    expect(isBottomNavItemActive(item, "/updates/1")).toBe(true);
    expect(isBottomNavItemActive(item, "/settingsx")).toBe(false);
    expect(isBottomNavItemActive(item, "/")).toBe(false);
    const exact = { href: "/timeline", label: "これまで", icon: "📅" };
    expect(isBottomNavItemActive(exact, "/timeline")).toBe(true);
    expect(isBottomNavItemActive(exact, "/timeline/x")).toBe(false);
  });

  it("ラベルの文字は 12px 以上(text-xs)で、折り返さない(#535)", () => {
    render(<BottomNav items={items} hasDraft={false} onHomeReselect={vi.fn()} />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("text-xs");
      expect(link.className).not.toContain("text-[11px]");
      expect(link.className).toContain("whitespace-nowrap");
    }
  });

  it("disabledReason の項目は、リンクにせず、押すと理由をトーストで知らせる(#531)", () => {
    render(
      <ToastProvider>
        <BottomNav
          items={[...items, { href: "/add", label: "足す", icon: "＋", disabledReason: "通信できないあいだは足せません" }]}
          hasDraft={false}
          onHomeReselect={vi.fn()}
        />
      </ToastProvider>,
    );
    expect(screen.queryByRole("link", { name: /足す/ })).toBeNull();
    const button = screen.getByRole("button", { name: /足す/ });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    // 読み上げでは、ラベルのあとに理由を読む。
    expect(button.textContent).toContain("通信できないあいだは足せません");
    expect(screen.queryAllByRole("status").some((el) => el.textContent?.includes("通信できないあいだは足せません"))).toBe(false);
    fireEvent.click(button);
    expect(screen.getAllByRole("status").some((el) => el.textContent?.includes("通信できないあいだは足せません"))).toBe(true);
  });

  it("primary の項目を押せなくしても、丸いボタンの形は保ち、輪は付けない", () => {
    pathname.value = "/add";
    render(
      <BottomNav items={[{ href: "/add", label: "足す", icon: "＋", primary: true, disabledReason: "通信できないあいだは足せません" }]} hasDraft onHomeReselect={vi.fn()} />,
    );
    const primary = screen.getByTestId("bottom-nav-primary");
    expect(primary.closest("button")?.getAttribute("aria-disabled")).toBe("true");
    expect(primary.className).not.toContain("outline-2");
  });
});
