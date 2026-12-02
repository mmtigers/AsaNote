import { describe, expect, it } from "vitest";
import { avatarPathFor, cropRectFromView, MAX_AVATAR_ZOOM, squareCropRect } from "./childAvatars";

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

describe("cropRectFromView", () => {
  it("拡大率 1・中央は、squareCropRect と同じ", () => {
    expect(cropRectFromView(400, 200, { zoom: 1, cx: 0.5, cy: 0.5 })).toEqual({ x: 100, y: 0, size: 200 });
  });
  it("拡大すると、正方形が小さくなる(2倍なら一辺が半分)", () => {
    expect(cropRectFromView(400, 400, { zoom: 2, cx: 0.5, cy: 0.5 })).toEqual({ x: 100, y: 100, size: 200 });
  });
  it("中心が端に寄っても、範囲は写真の内側に収まる", () => {
    expect(cropRectFromView(400, 400, { zoom: 2, cx: 0, cy: 1 })).toEqual({ x: 0, y: 200, size: 200 });
  });
  it("拡大率は 1〜上限に丸める", () => {
    expect(cropRectFromView(500, 500, { zoom: 0.1, cx: 0.5, cy: 0.5 }).size).toBe(500);
    expect(cropRectFromView(500, 500, { zoom: 99, cx: 0.5, cy: 0.5 }).size).toBe(500 / MAX_AVATAR_ZOOM);
  });
});

describe("avatarPathFor", () => {
  it("アップロードした人のフォルダに、子どもの id とランダムな値で置く(差し替えのたびに別のパス)", () => {
    expect(avatarPathFor("u1", "c1", "abcd1234")).toBe("u1/c1-abcd1234.jpg");
  });
});
