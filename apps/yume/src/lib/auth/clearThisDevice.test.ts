import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ clearOfflineCache: vi.fn(), clearChildrenCache: vi.fn() }));
vi.mock("@/lib/offlineCache", () => ({ clearOfflineCache: mocks.clearOfflineCache }));
vi.mock("@note/core/family/db/children", () => ({ clearChildrenCache: mocks.clearChildrenCache }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { clearThisDevice } from "./clearThisDevice";
import { saveCommentDraft, loadCommentDraft } from "@/lib/dreamDraft";
import { setOffline } from "@/lib/offlineState";

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  window.localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("clearThisDevice", () => {
  it("下書き・控え・「通信できない」の印を消す", async () => {
    saveCommentDraft("u1", "d1", "書きかけ");
    mocks.clearOfflineCache.mockResolvedValue(undefined);
    setOffline(true);
    await clearThisDevice();
    expect(loadCommentDraft("u1", "d1")).toBe("");
    expect(mocks.clearOfflineCache).toHaveBeenCalledTimes(1);
    expect(mocks.clearChildrenCache).toHaveBeenCalledTimes(1);
  });

  it("控えを消せなくても、ログアウトは止めない", async () => {
    mocks.clearOfflineCache.mockRejectedValue(new Error("boom"));
    await expect(clearThisDevice()).resolves.toBeUndefined();
  });
});
