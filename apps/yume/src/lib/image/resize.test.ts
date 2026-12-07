import { describe, expect, it } from "vitest";
import { fitWithin, ImageResizeError, MAX_EDGE, MAX_INPUT_BYTES, resizeToJpeg } from "./resize";

describe("fitWithin", () => {
  it("長い辺を 1600px に収め、縦横比を保つ。小さい写真は拡大しない", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: MAX_EDGE, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: MAX_EDGE });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(100000, 10)).toEqual({ width: MAX_EDGE, height: 1 });
  });
});

describe("resizeToJpeg", () => {
  it("大きすぎるファイルは読み込む前に断る", async () => {
    await expect(resizeToJpeg({ size: MAX_INPUT_BYTES + 1 } as Blob)).rejects.toEqual(new ImageResizeError("too-large"));
  });

  it("画像として読めなければ unreadable", async () => {
    // jsdom には createImageBitmap が無い(= 読み込めない端末と同じ扱いになる)。
    await expect(resizeToJpeg(new Blob(["not an image"]))).rejects.toMatchObject({ reason: "unreadable" });
  });
});
