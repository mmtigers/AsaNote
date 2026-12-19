import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PickedPlace } from "@note/core/map/googlePlaces";

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ auth: { getSession: mocks.getSession } }) }));

import { PlaceSearch } from "./PlaceSearch";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "t".repeat(30) } } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 親が名前を持つ形(記録・行きたいの画面と同じ)。 */
function Harness({ onPick = () => {}, before }: { onPick?: (p: PickedPlace) => void; before?: ReactNode }) {
  const [name, setName] = useState("");
  return (
    <PlaceSearch
      value={name}
      onChange={setName}
      onPick={(p) => {
        setName(p.name);
        onPick(p);
      }}
    >
      {before}
    </PlaceSearch>
  );
}

async function type(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "場所の名前" }), { target: { value: text } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

const status = () => screen.getByRole("status").textContent ?? "";

describe("PlaceSearch", () => {
  it("名前の欄は1つ。2文字以上で候補を出し、選ぶと確定した場所を渡す。候補のそばに Google Maps を出す", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith("autocomplete")
        ? json({ suggestions: [{ placeId: "ChIJabcdefghij", name: "姫路城", detail: "姫路市, 兵庫県" }] })
        : json({ place: { placeId: "ChIJabcdefghij", name: "姫路城", country: "JP", pref: "28", city: "姫路市" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);

    await type("姫");
    expect(fetchMock).not.toHaveBeenCalled();

    await type("姫路");
    expect(screen.getByText("Google Maps")).toBeTruthy();
    const headers = fetchMock.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${"t".repeat(30)}`);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /姫路城/ }));
    });
    expect(onPick).toHaveBeenCalledWith({ placeId: "ChIJabcdefghij", name: "姫路城", country: "JP", pref: "28", city: "姫路市" });
    expect(screen.queryByText("Google Maps")).toBeNull();
    expect((screen.getByRole("textbox", { name: "場所の名前" }) as HTMLInputElement).value).toBe("姫路城");
  });

  it("登録済みの候補(children)を、地図サービスの候補より先に1つの一覧で出す(#616)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ suggestions: [{ placeId: "ChIJabcdefghij", name: "姫路城", detail: "" }] })));
    render(<Harness before={<ul aria-label="登録済みの場所"><li>姫路城(登録済み)</li></ul>} />);
    await type("姫路");
    const lists = screen.getAllByRole("list").map((el) => el.getAttribute("aria-label"));
    expect(lists).toEqual(["登録済みの場所", "地図サービスの候補"]);
  });

  it("候補が0件のときは、見つからなかったことと、打った名前のまま進められることを出す(#618)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ suggestions: [] })));
    render(<Harness />);
    await type("うちの近所の公園");
    expect(status()).toMatch(/「うちの近所の公園」は.*見つかりませんでした/);
    expect(status()).toMatch(/打った名前のまま/);
  });

  it("さがしている間は、状態の行(role=status)に出す(#618)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    render(<Harness />);
    await type("姫路");
    expect(status()).toBe("さがしています…");
  });

  it("混み合っているときと通信できないときで、ちがう文を出し、もう一度さがせる(#618)", async () => {
    const fetchMock = vi.fn(async () => json({ error: "rate_limited" }, 429));
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await type("姫路");
    expect(status()).toMatch(/混み合っています/);
    expect(screen.getByRole("button", { name: "もう一度さがす" })).toBeTruthy();

    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByRole("button", { name: "もう一度さがす" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(status()).toMatch(/通信できない/);
  });

  it("検索が使えないときは、候補を出さず、手入力に案内する", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "unavailable" }, 503)));
    render(<Harness />);
    await type("姫路");
    expect(screen.queryByRole("list")).toBeNull();
    expect(status()).toMatch(/いまは検索が使えません/);
  });

  it("ログインのトークンが無ければ、通信せずに、ログインし直す案内を出す", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await type("姫路");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(status()).toMatch(/ログインが切れた/);
    expect(screen.getByRole("link", { name: "ログインし直す" }).getAttribute("href")).toBe("/login");
  });
});
