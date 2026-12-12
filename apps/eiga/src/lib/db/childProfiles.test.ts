import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getChildren: vi.fn() }));
vi.mock("@note/core/family/db/children", () => ({ getChildren: mocks.getChildren, MAX_NICKNAME_LENGTH: 30 }));

import { displayNameOf, getChildProfiles } from "./childProfiles";

beforeEach(() => {
  mocks.getChildren.mockReset();
});

describe("displayNameOf", () => {
  it("ニックネームがあればそれ、なければ名前", () => {
    expect(displayNameOf({ name: "はな", nickname: "はーちゃん" })).toBe("はーちゃん");
    expect(displayNameOf({ name: "はな", nickname: " " })).toBe("はな");
    expect(displayNameOf({ name: "はな", nickname: null })).toBe("はな");
  });
});

describe("getChildProfiles", () => {
  it("共通の children の一覧をそのまま返す", async () => {
    const hana = { id: "c1", name: "はな", created_by: "u1", created_at: "x", birth_date: "2021-08-20" };
    mocks.getChildren.mockResolvedValue([hana]);
    expect(await getChildProfiles()).toEqual([hana]);
  });
});

