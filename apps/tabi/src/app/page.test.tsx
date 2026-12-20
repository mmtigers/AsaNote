import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { place, visitOn } from "@/lib/testData";

const tokyo = place({ id: "p1", name: "新宿御苑", pref: "13", city: "新宿区", visits: [visitOn("2026-05-01"), visitOn("2026-06-01")] });
vi.mock("@/lib/TabiProvider", () => ({ useTabi: () => ({ places: [tokyo], me: "me" }) }));
vi.mock("@/components/Screen", () => ({ Screen: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/PlaceRow", () => ({ PlaceRow: ({ place: p }: { place: { name: string } }) => <p>{p.name}</p> }));

import WentPage from "./page";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function pathTitled(group: string, prefix: string): SVGPathElement {
  const paths = Array.from(screen.getByRole("group", { name: group }).querySelectorAll("path"));
  const found = paths.find((p) => p.querySelector("title")?.textContent?.startsWith(prefix));
  if (!found) throw new Error(`${prefix} が地図にありません`);
  return found;
}

describe("行った(地図)", () => {
  it("県・市区町村を押すと、名前と回数を文字で出す(塗りの濃さだけに頼らない。#528)", async () => {
    render(<WentPage />);
    fireEvent.click(pathTitled("日本地図", "東京"));
    expect(screen.getByText(/^東京・2回/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("group", { name: "市区町村の地図" })).toBeTruthy());
    fireEvent.click(pathTitled("市区町村の地図", "新宿区"));
    expect(screen.getByTestId("picked-city").textContent).toBe("新宿区・2回");
  });
});

describe("行ったの絞り込みの保持(#643)", () => {
  it("県・市区町村を選んで開き直しても、同じ絞り込みで出る", async () => {
    const first = render(<WentPage />);
    fireEvent.click(pathTitled("日本地図", "東京"));
    await waitFor(() => expect(screen.getByRole("group", { name: "市区町村の地図" })).toBeTruthy());
    fireEvent.click(pathTitled("市区町村の地図", "新宿区"));
    first.unmount();
    render(<WentPage />);
    expect(screen.getByTestId("picked-city").textContent).toBe("新宿区・2回");
  });

  it("保存された値が不正でも落ちず、全国に戻る", () => {
    window.sessionStorage.setItem("tabi-note:went:pref", "99");
    window.sessionStorage.setItem("tabi-note:went:scope", "bogus");
    render(<WentPage />);
    expect(screen.getByRole("button", { name: /全国/ }).getAttribute("aria-pressed")).toBe("true");
  });
});
