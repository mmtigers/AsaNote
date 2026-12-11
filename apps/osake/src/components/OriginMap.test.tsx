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
