import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { place, visitOn } from "@/lib/testData";
import type { RecordDraft } from "@/lib/record";

// #615・#616: 記録の場所の入力。登録済みに切り替わったことが分かり、「別の場所にする」で戻れる。同じ場所の二重登録を防ぐ。
const kiyomizu = place({ id: "p1", name: "清水寺", pref: "26", city: "京都市", visits: [visitOn("2026-01-01")] });
const m = vi.hoisted(() => ({ record: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }), useSearchParams: () => m.params }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "t".repeat(30) } } }) } }) }));
vi.mock("@/lib/TabiProvider", () => ({
  useTabi: () => ({
    ready: true, signedIn: true, me: "me", today: "2026-12-19", places: [kiyomizu], children: [], inGroup: false, error: null,
    record: m.record, retryPhotos: vi.fn(),
  }),
}));

import RecordPage from "./page";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const nameBox = () => screen.getByRole("textbox", { name: "場所の名前" }) as HTMLInputElement;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  m.record.mockReset().mockResolvedValue(null);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function typeName(text: string) {
  fireEvent.change(nameBox(), { target: { value: text } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

function fillRest() {
  fireEvent.change(screen.getByLabelText("行った日"), { target: { value: "2026-12-01" } });
  fireEvent.change(screen.getByRole("textbox", { name: /ひとこと/ }), { target: { value: "紅葉がきれい" } });
  fireEvent.click(screen.getByRole("button", { name: "また行きたい" }));
}

describe("記録の場所の入力", () => {
  it("登録済みの候補を選ぶと、その旨と「別の場所にする」が出て、入れた内容は残る。戻すと新しい場所の入力に戻る(#615)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ suggestions: [] })));
    render(<RecordPage />);
    fillRest();
    await typeName("清水");
    fireEvent.click(within(screen.getByRole("list", { name: "登録済みの場所" })).getByRole("button"));

    expect(screen.getByText(/登録済みの「/).textContent).toContain("清水寺");
    expect(nameBox().disabled).toBe(true);
    expect((screen.getByRole("textbox", { name: /ひとこと/ }) as HTMLTextAreaElement).value).toBe("紅葉がきれい");
    expect(screen.getByRole("button", { name: "また行きたい" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "別の場所にする" }));
    expect(nameBox().disabled).toBe(false);
    expect(nameBox().value).toBe("");
    expect((screen.getByRole("combobox", { name: "都道府県" }) as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("行った日") as HTMLInputElement).value).toBe("2026-12-01");
    expect((screen.getByRole("textbox", { name: /ひとこと/ }) as HTMLTextAreaElement).value).toBe("紅葉がきれい");
  });

  it("手で作った場所と同じ名前・都道府県の Google の候補を選ぶと、行った日を足す形になり、読み上げにも知らせる(#615・#616)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).endsWith("autocomplete")
        ? json({ suggestions: [{ placeId: "ChIJkiyomizu00", name: "清水寺", detail: "京都市東山区" }] })
        : json({ place: { placeId: "ChIJkiyomizu00", name: "清水寺", country: "JP", pref: "26", city: "京都市" } }),
    ));
    render(<RecordPage />);
    await typeName("きよみず");
    await act(async () => {
      fireEvent.click(within(screen.getByRole("list", { name: "地図サービスの候補" })).getByRole("button"));
    });
    expect(screen.getByRole("button", { name: "別の場所にする" })).toBeTruthy();
    expect(screen.getAllByRole("status").some((el) => /登録済みの場所なので、行った日を足します/.test(el.textContent ?? ""))).toBe(true);
  });

  it("登録済みと同じ名前・都道府県を手で入れて保存しようとすると、登録済みに足すかを選べる(#616)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ suggestions: [] })));
    render(<RecordPage />);
    fillRest();
    await typeName("清水寺");
    fireEvent.change(screen.getByRole("combobox", { name: "都道府県" }), { target: { value: "26" } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(m.record).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /登録済みの「清水寺」に足しますか/ })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "登録済みの場所に足す" }));
    });
    const saved = m.record.mock.calls[0]![0] as RecordDraft;
    expect(saved).toMatchObject({ placeId: "p1", name: "清水寺", memo: "紅葉がきれい", rating: 1 });
  });

  it("「新しい場所として記録する」を選べば、そのまま新しい場所で保存する(#616)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ suggestions: [] })));
    render(<RecordPage />);
    fillRest();
    await typeName("清水寺");
    fireEvent.change(screen.getByRole("combobox", { name: "都道府県" }), { target: { value: "26" } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "新しい場所として記録する" }));
    });
    expect((m.record.mock.calls[0]![0] as RecordDraft).placeId).toBeNull();
  });
});
