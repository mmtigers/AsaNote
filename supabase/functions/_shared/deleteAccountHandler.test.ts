// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIRM_PHRASE, PHOTO_BATCH, runDeleteAccount, type DeleteAccountStore } from "./deleteAccountHandler";

function makeStore(photoCount = 2, sakuhinCount = 0, avatarCount = 0, gohanCount = 0, yumeCount = 0, osakeCount = 0, tabiCount = 0, kadenCount = 0) {
  const calls: string[] = [];
  const removed: string[][] = [];
  const store: DeleteAccountStore = {
    photoPaths: vi.fn(async (userId: string) => {
      calls.push(`photoPaths:${userId}`);
      return Array.from({ length: photoCount }, (_, i) => `${userId}/r1/p${i}.jpg`);
    }),
    removePhotos: vi.fn(async (paths: string[]) => {
      calls.push("removePhotos");
      removed.push(paths);
    }),
    handoverFamilyRecords: vi.fn(async () => {}),
    leaveGroup: vi.fn(async (userId: string) => {
      calls.push(`leaveGroup:${userId}`);
    }),
    sakuhinPhotoPaths: vi.fn(async (userId: string) => {
      calls.push(`sakuhinPhotoPaths:${userId}`);
      return Array.from({ length: sakuhinCount }, (_, i) => `${userId}/w${i}.jpg`);
    }),
    removeSakuhinPhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeSakuhinPhotos");
      removed.push(paths);
    }),
    childAvatarPaths: vi.fn(async (userId: string) => Array.from({ length: avatarCount }, (_, i) => `${userId}/c${i}-a.jpg`)),
    removeChildAvatars: vi.fn(async (paths: string[]) => {
      calls.push("removeChildAvatars");
      removed.push(paths);
    }),
    gohanPhotoPaths: vi.fn(async (userId: string) => Array.from({ length: gohanCount }, (_, i) => `${userId}/r${i}/s.jpg`)),
    removeGohanPhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeGohanPhotos");
      removed.push(paths);
    }),
    yumePhotoPaths: vi.fn(async (userId: string) => Array.from({ length: yumeCount }, (_, i) => `${userId}/d1/p${i}.jpg`)),
    removeYumePhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeYumePhotos");
      removed.push(paths);
    }),
    kadenPhotoPaths: vi.fn(async (userId: string) => {
      calls.push(`kadenPhotoPaths:${userId}`);
      return Array.from({ length: kadenCount }, (_, i) => `${userId}/e1/k${i}.jpg`);
    }),
    removeKadenPhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeKadenPhotos");
      removed.push(paths);
    }),
    osakePhotoPaths: vi.fn(async (userId: string) => Array.from({ length: osakeCount }, (_, i) => `${userId}/d1/t${i}.jpg`)),
    removeOsakePhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeOsakePhotos");
      removed.push(paths);
    }),
    tabiPhotoPaths: vi.fn(async (userId: string) => Array.from({ length: tabiCount }, (_, i) => `${userId}/p1/v1/x${i}.jpg`)),
    removeTabiPhotos: vi.fn(async (paths: string[]) => {
      calls.push("removeTabiPhotos");
      removed.push(paths);
    }),
    deleteUser: vi.fn(async (userId: string) => {
      calls.push(`deleteUser:${userId}`);
    }),
  };
  return { store, calls, removed };
}

describe("runDeleteAccount(退会。#290)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("写真の実体 → グループの所属 → アカウントの順に消す(子どもの引き継ぎを連鎖削除の順序に頼らない)", async () => {
    const { store, calls } = makeStore();
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["photoPaths:u1", "removePhotos", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "kadenPhotoPaths:u1", "deleteUser:u1"]);
  });

  it("確認の文言が違えば、何も消さない", async () => {
    const { store, calls } = makeStore();
    for (const confirm of [undefined, "", "退会", " 退会する", 1]) {
      const result = await runDeleteAccount(store, "u1", confirm);
      expect(result).toMatchObject({ ok: false, code: "bad_request" });
    }
    expect(calls).toEqual([]);
  });

  it("写真が無ければ Storage の削除は呼ばない", async () => {
    const { store, calls } = makeStore(0);
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(calls).toEqual(["photoPaths:u1", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "kadenPhotoPaths:u1", "deleteUser:u1"]);
  });

  it("写真が多ければ、分けて消す", async () => {
    const { store, removed } = makeStore(PHOTO_BATCH * 2 + 1);
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(removed.map((r) => r.length)).toEqual([PHOTO_BATCH, PHOTO_BATCH, 1]);
  });

  it("写真を消せなければ、グループの所属もアカウントも消さない(写真の実体を残したまま消さない)", async () => {
    const { store, calls } = makeStore();
    vi.mocked(store.removePhotos).mockRejectedValue(new Error("storage"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("leaveGroup:u1");
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("グループから抜けられなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore();
    vi.mocked(store.leaveGroup).mockRejectedValue(new Error("db"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("失敗のログに、利用者の ID やエラーの本文を出さない", async () => {
    const { store } = makeStore();
    vi.mocked(store.deleteUser).mockRejectedValue(new Error("user u1 secret detail"));
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain("u1");
    expect(logged).not.toContain("secret");
  });

  it("かざるノートの作品の写真は、グループの所属を消して子どもを引き継いだ後に、残っている分だけ消す", async () => {
    const { store, calls, removed } = makeStore(1, 3);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["photoPaths:u1", "removePhotos", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "removeSakuhinPhotos", "kadenPhotoPaths:u1", "deleteUser:u1"]);
    expect(removed[1]).toEqual(["u1/w0.jpg", "u1/w1.jpg", "u1/w2.jpg"]);
  });

  it("かざるノートの写真を消せなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore(0, 1);
    vi.mocked(store.removeSakuhinPhotos).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("引き継がれなかった子どもの顔写真を、アカウントを消す前に消す", async () => {
    const { store, calls, removed } = makeStore(0, 0, 2);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["photoPaths:u1", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "removeChildAvatars", "kadenPhotoPaths:u1", "deleteUser:u1"]);
    expect(removed[0]).toEqual(["u1/c0-a.jpg", "u1/c1-a.jpg"]);
  });

  it("顔写真を消せなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore(0, 0, 1);
    vi.mocked(store.removeChildAvatars).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("ごはんノートの写真・スクショは、グループの所属を消してレシピを家族へ移した後に、残っている分だけ消す", async () => {
    const { store, calls, removed } = makeStore(0, 0, 0, 2);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["photoPaths:u1", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "removeGohanPhotos", "kadenPhotoPaths:u1", "deleteUser:u1"]);
    expect(removed[0]).toEqual(["u1/r0/s.jpg", "u1/r1/s.jpg"]);
  });

  it("ごはんノートの写真を消せなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore(0, 0, 0, 1);
    vi.mocked(store.removeGohanPhotos).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("ゆめノートの写真は、グループの所属を消してゆめを家族へ引き継いだ後に、残っている分だけ消す", async () => {
    const { store, calls, removed } = makeStore(0, 0, 0, 0, 2);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["photoPaths:u1", "leaveGroup:u1", "sakuhinPhotoPaths:u1", "removeYumePhotos", "kadenPhotoPaths:u1", "deleteUser:u1"]);
    expect(removed[0]).toEqual(["u1/d1/p0.jpg", "u1/d1/p1.jpg"]);
  });

  it("ゆめノートの写真が多ければ、分けて消す", async () => {
    const { store, removed } = makeStore(0, 0, 0, 0, PHOTO_BATCH + 1);
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(removed.map((r) => r.length)).toEqual([PHOTO_BATCH, 1]);
  });

  it("ゆめノートの写真を消せなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore(0, 0, 0, 0, 1);
    vi.mocked(store.removeYumePhotos).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("家族への引き継ぎは、家族を判定できるよう、グループの所属を消す前に行う", async () => {
    const { store, calls } = makeStore(0);
    vi.mocked(store.handoverFamilyRecords).mockImplementation(async (id: string) => {
      calls.push(`handover:${id}`);
    });
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(calls.indexOf("handover:u1")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("handover:u1")).toBeLessThan(calls.indexOf("leaveGroup:u1"));
  });

  it("家族への引き継ぎに失敗したら、グループの所属もアカウントも消さない", async () => {
    const { store, calls } = makeStore();
    vi.mocked(store.handoverFamilyRecords).mockRejectedValueOnce(new Error("db"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("leaveGroup:u1");
    expect(calls).not.toContain("deleteUser:u1");
  });

  it.each([
    ["お酒ノート", "removeOsakePhotos", [2, 0]],
    ["たびノート", "removeTabiPhotos", [0, 2]],
  ] as const)("%sの写真を、アカウントを消す前に消す", async (_name, method, [osake, tabi]) => {
    const { store, calls, removed } = makeStore(0, 0, 0, 0, 0, osake, tabi);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(removed.map((r) => r.length)).toEqual([2]);
    expect(calls.indexOf(method)).toBeLessThan(calls.indexOf("deleteUser:u1"));
  });

  it.each([
    ["お酒ノート", "removeOsakePhotos", [1, 0]],
    ["たびノート", "removeTabiPhotos", [0, 1]],
  ] as const)("%sの写真を消せなければ、アカウントは消さない", async (_name, method, [osake, tabi]) => {
    const { store, calls } = makeStore(0, 0, 0, 0, 0, osake, tabi);
    vi.mocked(store[method]).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });

  it("かでんノートの写真は、グループの所属を消して家を家族へ移した後に、残っている家の分だけ消す(#484)", async () => {
    const { store, calls, removed } = makeStore(0, 0, 0, 0, 0, 0, 0, 2);
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toEqual({ ok: true });
    expect(calls.indexOf("kadenPhotoPaths:u1")).toBeGreaterThan(calls.indexOf("leaveGroup:u1"));
    expect(calls.indexOf("removeKadenPhotos")).toBeLessThan(calls.indexOf("deleteUser:u1"));
    expect(removed).toEqual([["u1/e1/k0.jpg", "u1/e1/k1.jpg"]]);
  });

  it("かでんノートの写真が多ければ、分けて消す", async () => {
    const { store, removed } = makeStore(0, 0, 0, 0, 0, 0, 0, PHOTO_BATCH + 1);
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(removed.map((r) => r.length)).toEqual([PHOTO_BATCH, 1]);
  });

  it("かでんノートの写真が無ければ、Storage の削除は呼ばない", async () => {
    const { store, calls } = makeStore(0);
    await runDeleteAccount(store, "u1", CONFIRM_PHRASE);
    expect(calls).toContain("kadenPhotoPaths:u1");
    expect(calls).not.toContain("removeKadenPhotos");
  });

  it("かでんノートの写真を消せなければ、アカウントは消さない", async () => {
    const { store, calls } = makeStore(0, 0, 0, 0, 0, 0, 0, 1);
    vi.mocked(store.removeKadenPhotos).mockRejectedValueOnce(new Error("storage down"));
    await expect(runDeleteAccount(store, "u1", CONFIRM_PHRASE)).resolves.toMatchObject({ ok: false, code: "failed" });
    expect(calls).not.toContain("deleteUser:u1");
  });
});
