import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

async function type(text: string) {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

describe("PlaceSearch", () => {
  it("2文字以上で候補を出し、選ぶと確定した場所を渡す。候補のそばに Google Maps を出す", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith("autocomplete")
        ? json({ suggestions: [{ placeId: "ChIJabcdefghij", name: "姫路城", detail: "姫路市, 兵庫県" }] })
        : json({ place: { placeId: "ChIJabcdefghij", name: "姫路城", country: "JP", pref: "28", city: "姫路市" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onPick = vi.fn();
    render(<PlaceSearch onPick={onPick} />);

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
  });

  it("検索が使えないときは、候補を出さず、手入力に案内する", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "unavailable" }, 503)));
    render(<PlaceSearch onPick={vi.fn()} />);
    await type("姫路");
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText(/検索が使えません/)).toBeTruthy();
  });

  it("ログインのトークンが無ければ、通信せずに手入力に案内する", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PlaceSearch onPick={vi.fn()} />);
    await type("姫路");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(/検索が使えません/)).toBeTruthy();
  });
});
