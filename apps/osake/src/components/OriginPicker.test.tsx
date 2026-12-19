import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Origin } from "@/lib/types";
import { OriginPicker } from "./OriginPicker";

afterEach(cleanup);

function Harness({ initial }: { initial: Origin }) {
  const [origin, setOrigin] = useState(initial);
  return (
    <>
      <OriginPicker kind="sake" origin={origin} onChange={setOrigin} />
      <output data-testid="pref">{origin.pref ?? ""}</output>
    </>
  );
}

describe("OriginPicker の県名のボタン(#602)", () => {
  it("全国のときは県名のボタンを出さず、案内を1行出す", () => {
    render(<Harness initial={{ country: "392", pref: null, region: null }} />);
    expect(screen.getByText("地方を選ぶと、県名からも選べます。")).toBeTruthy();
    expect(screen.queryByRole("group", { name: /の県$/ })).toBeNull();
  });

  it("地方を選ぶと、その地方の県名のボタンが並び、押すと産地が決まって地図の県も選ばれる", () => {
    render(<Harness initial={{ country: "392", pref: null, region: null }} />);
    fireEvent.click(within(screen.getByRole("group", { name: "地方" })).getByRole("button", { name: "四国" }));
    const prefs = screen.getByRole("group", { name: "四国の県" });
    expect(within(prefs).getAllByRole("button").map((b) => b.textContent)).toEqual(["徳島", "香川", "愛媛", "高知"]);
    fireEvent.click(within(prefs).getByRole("button", { name: "香川" }));
    expect(screen.getByTestId("pref").textContent).toBe("37");
    expect(within(prefs).getByRole("button", { name: /香川/ }).getAttribute("aria-pressed")).toBe("true");
    const map = screen.getByRole("group", { name: "日本地図" });
    expect(within(map).getByRole("button", { name: "香川" }).getAttribute("aria-pressed")).toBe("true");
    // もう一度押すと外れる(地図と同じ)。
    fireEvent.click(within(prefs).getByRole("button", { name: /香川/ }));
    expect(screen.getByTestId("pref").textContent).toBe("");
  });

  it("県が入っていれば、その地方を開いた状態で始まる", () => {
    render(<Harness initial={{ country: "392", pref: "15", region: null }} />);
    expect(screen.getByRole("group", { name: "中部の県" })).toBeTruthy();
  });

  it("県名のボタンと地方のチップは高さ44px以上(min-h-11)", () => {
    render(<Harness initial={{ country: "392", pref: "15", region: null }} />);
    for (const b of [...within(screen.getByRole("group", { name: "地方" })).getAllByRole("button"), ...within(screen.getByRole("group", { name: "中部の県" })).getAllByRole("button")]) {
      expect(b.className).toContain("min-h-11");
    }
  });
});
