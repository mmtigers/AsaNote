import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@note/core/platform/components/BottomNav", () => ({ BottomNav: () => <nav aria-label="メインメニュー" /> }));

import { AppBottomNav } from "./AppBottomNav";
import { UiProvider, useUi, type Overlay } from "@/lib/UiProvider";

let ui: ReturnType<typeof useUi> | null = null;
function Grab() {
  const v = useUi();
  useEffect(() => {
    ui = v;
  });
  return null;
}

afterEach(() => {
  cleanup();
  ui = null;
});

const nav = () => screen.queryByRole("navigation", { name: "メインメニュー" });

describe("AppBottomNav(#604)", () => {
  it("全画面・シートを開いていないときは下のタブを出す", () => {
    render(<UiProvider><Grab /><AppBottomNav /></UiProvider>);
    expect(nav()).not.toBeNull();
  });

  it.each<Exclude<Overlay, null>>([
    { kind: "movie", movieId: null },
    { kind: "record", movieId: "m1" },
    { kind: "watch", watchId: "w1" },
    { kind: "rank", movieId: "m1" },
    { kind: "omakase", movieIds: ["m1"] },
  ])("$kind を開いている間は下のタブを出さず、閉じると戻る", (o) => {
    render(<UiProvider><Grab /><AppBottomNav /></UiProvider>);
    act(() => ui?.open(o));
    expect(nav()).toBeNull();
    act(() => ui?.close());
    expect(nav()).not.toBeNull();
  });
});
