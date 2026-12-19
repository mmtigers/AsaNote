import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startState } from "@/lib/state";
import AppliancePage from "./page";

// 家電の詳しい画面の上に「← 家電の一覧」を置く。どこから来ても、戻り先は家電の一覧(#592)。
const state = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }] });
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams({ id: state.emps[0]!.id }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/store", () => ({ useKadenState: () => state }));
vi.mock("@/components/shellContext", () => ({ useShell: () => ({ toast: vi.fn(), openEmpEdit: vi.fn() }) }));
vi.mock("@/components/useDoCare", () => ({ useDoCare: () => vi.fn() }));
vi.mock("@/components/parts", () => ({ EventRow: () => null, Loading: () => null, today: () => new Date(2026, 11, 19, 12) }));

afterEach(cleanup);

describe("家電の詳しい画面", () => {
  it("上に、家電の一覧へ戻るリンクがある(押せる高さ 44px 以上)", () => {
    render(<AppliancePage />);
    const back = screen.getByRole("link", { name: "← 家電の一覧" });
    expect(back.getAttribute("href")).toBe("/appliances");
    expect(back.className).toContain("min-h-11");
    // 画面のいちばん上(家電のカードより前)にある
    expect(back.compareDocumentPosition(screen.getByRole("heading", { level: 2, name: "冷蔵庫" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
