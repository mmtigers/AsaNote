import { describe, expect, it } from "vitest";
import { avatarPathFor, squareCropRect } from "./childAvatars";

describe("squareCropRect", () => {
  it("横長は、左右を均等に切って中央の正方形にする", () => {
    expect(squareCropRect(400, 200)).toEqual({ x: 100, y: 0, size: 200 });
  });
  it("縦長は、上下を均等に切る", () => {
    expect(squareCropRect(200, 401)).toEqual({ x: 0, y: 100, size: 200 });
  });
  it("正方形はそのまま", () => {
    expect(squareCropRect(300, 300)).toEqual({ x: 0, y: 0, size: 300 });
  });
});

describe("avatarPathFor", () => {
  it("アップロードした人のフォルダに、子どもの id とランダムな値で置く(差し替えのたびに別のパス)", () => {
    expect(avatarPathFor("u1", "c1", "abcd1234")).toBe("u1/c1-abcd1234.jpg");
  });
});
