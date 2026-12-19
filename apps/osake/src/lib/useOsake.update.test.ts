import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Drink, Tasting } from "@/lib/types";

// 記録を直す(#599): お酒の欄は登録した本人だけ、写真は行から外してから消し、新しい写真を置いてから付ける。
const log: string[] = [];
const m = vi.hoisted(() => ({
  listDrinks: vi.fn(),
  listTastings: vi.fn(),
  updateDrink: vi.fn(),
  updateTasting: vi.fn(),
  setTastingPhoto: vi.fn(),
  removePhotos: vi.fn(),
  uploadPhoto: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/drinks", () => ({
  listDrinks: m.listDrinks,
  listTastings: m.listTastings,
  listDisplayNames: () => Promise.resolve(new Map()),
  createDrink: vi.fn(),
  createTasting: vi.fn(),
  deleteDrink: vi.fn(),
  deleteTasting: vi.fn(),
  removePhotos: m.removePhotos,
  setDrinkShared: vi.fn(),
  setTastingPhoto: m.setTastingPhoto,
  updateDrink: m.updateDrink,
  updateTasting: m.updateTasting,
  uploadPhoto: m.uploadPhoto,
}));
vi.mock("@/lib/imageResize", () => ({
  ImageResizeError: class extends Error {},
  resizeToJpeg: (b: Blob) => Promise.resolve(b),
}));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: () => Promise.resolve([]), getMyGroup: () => Promise.resolve(null) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@note/core/platform/useToday", () => ({ useToday: () => "2026-12-19" }));

import { useOsake } from "./useOsake";
import { draftFromTasting } from "./record";

const myDrink: Drink = { id: "d1", kind: "sake", name: "山の雫", wineColor: null, origin: { country: "392", pref: "15", region: null }, shared: true, createdBy: "me", createdAt: "2026-12-01T00:00:00Z" };
const familyDrink: Drink = { ...myDrink, id: "d2", name: "家族のお酒", createdBy: "fam" };
const t1: Tasting = { id: "t1", drinkId: "d1", createdBy: "me", tastedOn: "2026-12-05", rating: 2, body: 3, axis: 3, cups: 1, scene: "home", memo: null, photoPath: "me/d1/t1.jpg", createdAt: "2026-12-05T10:00:00Z" };
const t2: Tasting = { ...t1, id: "t2", drinkId: "d2", photoPath: null };
const t3: Tasting = { ...t1, id: "t3", drinkId: "d2", createdBy: "fam", photoPath: null };

async function setup() {
  const hook = renderHook(() => useOsake());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  log.length = 0;
  m.listDrinks.mockResolvedValue([myDrink, familyDrink]);
  m.listTastings.mockResolvedValue([t1, t2, t3]);
  m.updateDrink.mockImplementation(async (id: string, c: Partial<Drink>) => {
    log.push("updateDrink");
    return { ...myDrink, id, ...c };
  });
  m.updateTasting.mockImplementation(async (id: string, c: Partial<Tasting>, photoPath?: string | null) => {
    log.push(`updateTasting:${photoPath === undefined ? "keep" : String(photoPath)}`);
    const base = [t1, t2].find((t) => t.id === id)!;
    return { ...base, ...c, photoPath: photoPath === undefined ? base.photoPath : photoPath };
  });
  m.removePhotos.mockImplementation(async (paths: string[]) => {
    log.push(`remove:${paths.join(",")}`);
  });
  m.uploadPhoto.mockImplementation(async (path: string) => {
    log.push(`upload:${path}`);
  });
  m.setTastingPhoto.mockImplementation(async (id: string, path: string | null) => {
    log.push(`setPhoto:${path}`);
    return { ...t1, id, photoPath: path };
  });
});

describe("useOsake.updateTasting(#599)", () => {
  it("自分のお酒なら、名前と記録を直して画面の値も変わる。写真はそのまま", async () => {
    const { result } = await setup();
    const draft = { ...draftFromTasting(myDrink, t1), name: "山の雫 純米", rating: 1 as const };
    let ok = false;
    await act(async () => {
      ok = await result.current.updateTasting("t1", draft);
    });
    expect(ok).toBe(true);
    expect(log).toEqual(["updateDrink", "updateTasting:keep"]);
    expect(result.current.drinks.find((d) => d.id === "d1")?.name).toBe("山の雫 純米");
    expect(result.current.tastings.find((t) => t.id === "t1")?.rating).toBe(1);
  });

  it("お酒の欄が変わっていなければ、お酒は書き換えない", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateTasting("t1", { ...draftFromTasting(myDrink, t1), memo: "あとで直した" });
    });
    expect(m.updateDrink).not.toHaveBeenCalled();
  });

  it("家族のお酒に付けた自分の記録では、お酒の欄は直さない", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateTasting("t2", { ...draftFromTasting(familyDrink, t2), name: "書き換えたい名前" });
    });
    expect(m.updateDrink).not.toHaveBeenCalled();
    expect(m.updateTasting).toHaveBeenCalledTimes(1);
  });

  it("家族が付けた記録は直せない", async () => {
    const { result } = await setup();
    let ok = true;
    await act(async () => {
      ok = await result.current.updateTasting("t3", draftFromTasting(familyDrink, t3));
    });
    expect(ok).toBe(false);
    expect(m.updateTasting).not.toHaveBeenCalled();
    expect(result.current.error).toBe("この記録は直せません");
  });

  it("写真を外す: 行から外してから、古い写真を消す", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateTasting("t1", draftFromTasting(myDrink, t1), { type: "remove" });
    });
    expect(log).toEqual(["updateTasting:null", "remove:me/d1/t1.jpg"]);
    expect(result.current.tastings.find((t) => t.id === "t1")?.photoPath).toBeNull();
  });

  it("写真をとりかえる: 行から外す → 古い写真を消す → 新しい写真を置く → 行に付ける", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateTasting("t1", draftFromTasting(myDrink, t1), { type: "replace", file: new Blob(["x"]) });
    });
    expect(log).toEqual(["updateTasting:null", "remove:me/d1/t1.jpg", "upload:me/d1/t1.jpg", "setPhoto:me/d1/t1.jpg"]);
    expect(result.current.tastings.find((t) => t.id === "t1")?.photoPath).toBe("me/d1/t1.jpg");
  });

  it("新しい写真を置けなかったら、写真の無い記録として残し、選び直すよう知らせる", async () => {
    m.uploadPhoto.mockRejectedValueOnce(new Error("offline"));
    const { result } = await setup();
    let ok = true;
    await act(async () => {
      ok = await result.current.updateTasting("t1", draftFromTasting(myDrink, t1), { type: "replace", file: new Blob(["x"]) });
    });
    expect(ok).toBe(false);
    expect(m.setTastingPhoto).not.toHaveBeenCalled();
    expect(result.current.tastings.find((t) => t.id === "t1")?.photoPath).toBeNull();
    expect(result.current.error).toContain("写真をもう一度選んでください");
  });

  it("記録の保存に失敗したら、写真には触らない", async () => {
    m.updateTasting.mockRejectedValueOnce(new Error("offline"));
    const { result } = await setup();
    let ok = true;
    await act(async () => {
      ok = await result.current.updateTasting("t1", draftFromTasting(myDrink, t1), { type: "remove" });
    });
    expect(ok).toBe(false);
    expect(m.removePhotos).not.toHaveBeenCalled();
  });

  it("入力に不足があれば保存しない", async () => {
    const { result } = await setup();
    let ok = true;
    await act(async () => {
      ok = await result.current.updateTasting("t1", { ...draftFromTasting(myDrink, t1), name: " " });
    });
    expect(ok).toBe(false);
    expect(m.updateTasting).not.toHaveBeenCalled();
  });
});
