import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/TabiProvider", () => ({ useTabi: () => ({ places: [] }) }));

import { PlaceFields } from "./PlaceFields";

afterEach(cleanup);

type Value = { country: string; pref: string | null; city: string | null };

function Harness({ initial, onValue }: { initial: Value; onValue: (v: Value) => void }) {
  const [v, setV] = useState(initial);
  return (
    <PlaceFields
      {...v}
      onChange={(n) => {
        setV(n);
        onValue(n);
      }}
    />
  );
}

describe("PlaceFields(地図で選ぶ)", () => {
  it("県をタップすると市区町村の地図に変わり、市区町村をタップすると選んだ内容に戻る", async () => {
    const seen: Value[] = [];
    render(<Harness initial={{ country: "JP", pref: null, city: null }} onValue={(v) => seen.push(v)} />);
    expect(screen.getByText("県をタップして選びます")).toBeTruthy();
    fireEvent.click(screen.getByRole("group", { name: "日本地図" }).querySelector("path")!);
    expect(seen.at(-1)?.pref).toMatch(/^\d\d$/);
    await waitFor(() => expect(screen.getByRole("group", { name: "市区町村の地図" })).toBeTruthy());
    fireEvent.click(screen.getByRole("group", { name: "市区町村の地図" }).querySelector("path")!);
    expect(seen.at(-1)?.city).toBeTruthy();
    expect(screen.getByText(/📍/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "えらびなおす" })).toBeTruthy();
  });

  it("「市区町村は選ばない」で市区町村を空にして閉じる", async () => {
    const seen: Value[] = [];
    render(<Harness initial={{ country: "JP", pref: "28", city: "姫路市" }} onValue={(v) => seen.push(v)} />);
    fireEvent.click(screen.getByRole("button", { name: "えらびなおす" }));
    fireEvent.click(screen.getByRole("button", { name: "今の選択のままにする" }));
    expect(screen.getByText(/兵庫・姫路市/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "えらびなおす" }));
    fireEvent.click(screen.getByRole("group", { name: "日本地図" }).querySelectorAll("path")[0]!);
    await waitFor(() => screen.getByRole("button", { name: "市区町村は選ばない" }));
    fireEvent.click(screen.getByRole("button", { name: "市区町村は選ばない" }));
    expect(seen.at(-1)?.city).toBeNull();
    expect(screen.getByText(/📍/)).toBeTruthy();
  });

  it("海外のときは地図を出さない", () => {
    render(<Harness initial={{ country: "FR", pref: null, city: null }} onValue={() => {}} />);
    expect(screen.queryByRole("group", { name: "日本地図" })).toBeNull();
  });
});
