import { isBottomNavItemActive } from "@note/core/platform/components/BottomNav";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: null, loading: true }) }));
const { NAV_ITEMS } = await import("./Shell");

const activeLabels = (pathname: string) => NAV_ITEMS.filter((item) => isBottomNavItemActive(item, pathname)).map((item) => item.label);

// 下のタブに「家電」を置き、家電の一覧と家電の詳しい画面で選ばれた状態にする(#591)。
describe("かでんノートの下のタブ", () => {
  it("家電・履歴・記録する・設定の順に並ぶ", () => {
    expect(NAV_ITEMS.map((item) => [item.label, item.href])).toEqual([
      ["家電", "/appliances"],
      ["履歴", "/history"],
      ["記録する", "/"],
      ["設定", "/settings"],
    ]);
  });

  it("家電の一覧と、家電の詳しい画面で「家電」が選ばれる", () => {
    expect(activeLabels("/appliances")).toEqual(["家電"]);
    expect(activeLabels("/appliance")).toEqual(["家電"]);
  });

  it("ほかの画面の選ばれ方は変わらない", () => {
    expect(activeLabels("/history")).toEqual(["履歴"]);
    expect(activeLabels("/")).toEqual(["記録する"]);
    expect(activeLabels("/settings/data")).toEqual(["設定"]);
    expect(activeLabels("/updates")).toEqual(["設定"]);
  });
});
