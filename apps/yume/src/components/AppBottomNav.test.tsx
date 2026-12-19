import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn() }) }));

import { AppBottomNav } from "./AppBottomNav";

afterEach(cleanup);

describe("AppBottomNav(#584)", () => {
  it.each(["/add", "/edit", "/fulfill"])("%s では下のタブを隠す(下の固定バーを出すため)", (pathname) => {
    nav.pathname = pathname;
    render(<AppBottomNav />);
    expect(screen.queryByRole("navigation", { name: "メインメニュー" })).toBeNull();
  });

  it("一覧・詳細では下のタブを出す", () => {
    for (const pathname of ["/", "/item"]) {
      nav.pathname = pathname;
      render(<AppBottomNav />);
      expect(screen.getByRole("navigation", { name: "メインメニュー" })).toBeTruthy();
      cleanup();
    }
  });
});
