import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    expect(screen.getByText(/地図の県をタップするか/)).toBeTruthy();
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

  it("都道府県をプルダウンから選べ、地図の県を選ぶとプルダウンも変わる(#614)", async () => {
    const seen: Value[] = [];
    render(<Harness initial={{ country: "JP", pref: null, city: null }} onValue={(v) => seen.push(v)} />);
    const select = screen.getByRole("combobox", { name: "都道府県" }) as HTMLSelectElement;
    expect(select.value).toBe("");
    // 地方ごとに区切ってある
    expect(select.querySelector('optgroup[label="近畿"] option[value="28"]')?.textContent).toBe("兵庫県");

    fireEvent.change(select, { target: { value: "28" } });
    expect(seen.at(-1)).toEqual({ country: "JP", pref: "28", city: null });
    // 地図で押したときと同じく、市区町村の地図へ進む
    await waitFor(() => expect(screen.getByRole("group", { name: "市区町村の地図" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "← 県を選びなおす" }));
    fireEvent.click(within(screen.getByRole("group", { name: "日本地図" })).getByRole("button", { name: /^大阪/ }));
    expect(seen.at(-1)?.pref).toBe("27");
    expect(select.value).toBe("27");
  });

  it("地図の県は名前と回数で読まれ、キーボード(矢印キー・Enter)で選べる(#614)", async () => {
    const seen: Value[] = [];
    render(<Harness initial={{ country: "JP", pref: null, city: null }} onValue={(v) => seen.push(v)} />);
    const map = screen.getByRole("group", { name: "日本地図" });
    const prefs = Array.from(map.querySelectorAll('[role="button"]'));
    expect(prefs).toHaveLength(47);
    // Tab で止まるのは1つだけ(47県を全部 Tab で回らない)
    expect(prefs.filter((el) => el.getAttribute("tabindex") === "0")).toHaveLength(1);
    const hokkaido = within(map).getByRole("button", { name: "北海道" });
    expect(hokkaido.getAttribute("tabindex")).toBe("0");
    hokkaido.focus();
    fireEvent.keyDown(hokkaido, { key: "ArrowRight" });
    const aomori = within(map).getByRole("button", { name: "青森" });
    expect(document.activeElement).toBe(aomori);
    expect(aomori.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(aomori, { key: "Enter" });
    expect(seen.at(-1)?.pref).toBe("02");
    expect((screen.getByRole("combobox", { name: "都道府県" }) as HTMLSelectElement).value).toBe("02");
    // 市区町村の地図も名前付きのボタンで、Space で選べる
    await waitFor(() => expect(screen.getByRole("group", { name: "市区町村の地図" })).toBeTruthy());
    const city = screen.getByRole("group", { name: "市区町村の地図" }).querySelector('[role="button"][tabindex="0"]') as SVGElement;
    expect(city.getAttribute("aria-label")).toBeTruthy();
    fireEvent.keyDown(city, { key: " " });
    expect(seen.at(-1)?.city).toBe(city.getAttribute("aria-label"));
  });

  it("検索などで県が入ると、プルダウンにも出る。固定のときはプルダウンも押せない", () => {
    const { rerender } = render(<PlaceFields country="JP" pref={null} city={null} onChange={() => {}} />);
    rerender(<PlaceFields country="JP" pref="26" city="京都市" onChange={() => {}} disabled />);
    const select = screen.getByRole("combobox", { name: "都道府県" }) as HTMLSelectElement;
    expect(select.value).toBe("26");
    expect(select.disabled).toBe(true);
  });

  it("海外のときは地図を出さない", () => {
    render(<Harness initial={{ country: "FR", pref: null, city: null }} onValue={() => {}} />);
    expect(screen.queryByRole("group", { name: "日本地図" })).toBeNull();
  });
});
