import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// #617: 写真を送れなかったとき、送れなかった写真を返し、同じ記録に送り直せる。縮小できない写真は分けて数える。
const m = vi.hoisted(() => ({
  listPlaces: vi.fn(), recordVisit: vi.fn(), uploadPhoto: vi.fn(), addPhotoRow: vi.fn(), resizeToJpeg: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/places", async (orig) => ({
  ...(await orig<typeof import("@/lib/db/places")>()),
  listPlaces: m.listPlaces, listDisplayNames: async () => new Map(), recordVisit: m.recordVisit, uploadPhoto: m.uploadPhoto, addPhotoRow: m.addPhotoRow,
}));
vi.mock("@/lib/imageResize", async (orig) => ({ ...(await orig<typeof import("@/lib/imageResize")>()), resizeToJpeg: m.resizeToJpeg }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: async () => [], getMyGroup: async () => null }));
vi.mock("@note/core/family/db/children", () => ({ getChildren: async () => [] }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { ImageResizeError } from "./imageResize";
import { newDraft } from "./record";
import { TabiProvider, useTabi } from "./TabiProvider";

const wrapper = ({ children }: { children: ReactNode }) => <TabiProvider>{children}</TabiProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  m.listPlaces.mockResolvedValue([]);
  m.recordVisit.mockResolvedValue({ placeId: "p1", visitId: "v1" });
  m.resizeToJpeg.mockImplementation(async (b: Blob) => {
    if ((b as File).name === "broken.heic") throw new ImageResizeError("unreadable");
    return b;
  });
  m.addPhotoRow.mockResolvedValue(undefined);
});

describe("TabiProvider の写真の送信(#617)", () => {
  it("送れなかった写真と、読み込めなかった枚数を分けて返し、送れなかった写真だけを送り直せる", async () => {
    const { result } = renderHook(() => useTabi(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    const ok = new File(["a"], "ok.jpg");
    const flaky = new File(["b"], "flaky.jpg");
    const broken = new File(["c"], "broken.heic");
    m.uploadPhoto.mockImplementation(async (path: string) => {
      if (m.uploadPhoto.mock.calls.length === 2) throw new Error("network");
      return path;
    });

    const draft = { ...newDraft(result.current.today), name: "姫路城", pref: "28", rating: 1 as const };
    let r: Awaited<ReturnType<typeof result.current.record>> = null;
    await act(async () => {
      r = await result.current.record(draft, [ok, flaky, broken], { placeId: "p1", visitId: "v1" });
    });
    expect(r).not.toBeNull();
    const res = r!;
    expect(res.failed).toEqual([{ blob: flaky, position: 1 }]);
    expect(res.unreadable).toBe(1);

    m.uploadPhoto.mockResolvedValue("ok");
    let again: Awaited<ReturnType<typeof result.current.retryPhotos>> | null = null;
    await act(async () => {
      again = await result.current.retryPhotos(res.placeId, res.visitId, res.failed);
    });
    expect(again).toEqual({ failed: [], unreadable: 0 });
    // 送り直した写真は、元の並び(2枚目)のまま同じ記録に付く
    expect(m.addPhotoRow).toHaveBeenLastCalledWith(expect.objectContaining({ visitId: "v1", position: 1 }));
  });
});
