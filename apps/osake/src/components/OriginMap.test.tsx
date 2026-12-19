import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OriginMap } from "./OriginMap";

afterEach(cleanup);

describe("OriginMap", () => {
  it("日本: 県をタップすると、その県の番号が渡る。飲んだ県には本数がつく", () => {
    const onPref = vi.fn();
    render(<OriginMap country="392" area={null} prefCounts={new Map([["15", 3]])} regionCounts={new Map()} selectedPref={null} selectedRegion={null} onPref={onPref} />);
    fireEvent.click(screen.getByRole("button", { name: "新潟 3本" }));
    expect(onPref).toHaveBeenCalledWith("15");
    expect(screen.getAllByRole("button")).toHaveLength(47);
  });

  it("海外: 産地の点をタップすると、産地の名前が渡る。飲んだ産地は本数と名前が出る", () => {
    const onRegion = vi.fn();
    render(<OriginMap country="250" area={null} prefCounts={new Map()} regionCounts={new Map([["ボルドー", 2]])} selectedPref={null} selectedRegion={null} onRegion={onRegion} />);
    fireEvent.click(screen.getByRole("button", { name: "ボルドー 2本" }));
    expect(onRegion).toHaveBeenCalledWith("ボルドー");
    expect(screen.getByText("ボルドー 2")).toBeTruthy();
  });

  it("選んだ産地は押された状態になる", () => {
    render(<OriginMap country="250" area={null} prefCounts={new Map()} regionCounts={new Map()} selectedPref={null} selectedRegion="ロワール" onRegion={() => {}} />);
    expect(screen.getByRole("button", { name: "ロワール" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("OriginMap のキーボードの移動(#602)", () => {
  it("地方を選んでいるときは、その地方の県だけが Tab で移れる", () => {
    // 関東(AREAS[2]: 08〜14)
    render(<OriginMap country="392" area={2} prefCounts={new Map()} regionCounts={new Map()} selectedPref={null} selectedRegion={null} onPref={() => {}} />);
    const focusable = screen.getAllByRole("button").filter((b) => b.getAttribute("tabindex") === "0");
    expect(focusable.map((b) => b.getAttribute("aria-label"))).toEqual(["茨城", "栃木", "群馬", "埼玉", "千葉", "東京", "神奈川"]);
  });

  it("全国のときは、すべての県が Tab で移れる(これまでの地図と同じ)", () => {
    render(<OriginMap country="392" area={null} prefCounts={new Map()} regionCounts={new Map()} selectedPref={null} selectedRegion={null} onPref={() => {}} />);
    expect(screen.getAllByRole("button").every((b) => b.getAttribute("tabindex") === "0")).toBe(true);
  });
});
