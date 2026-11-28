import { describe, expect, it } from "vitest";
import { applyHomography, fitWithin, homography, initialQuad, isValidQuad, outputSize, warpPixels, type Quad } from "./perspective";

const square: Quad = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];

describe("homography", () => {
  it("4つの点を、指定した4つの点へ写す", () => {
    const tilted: Quad = [
      [10, 20],
      [90, 5],
      [120, 110],
      [-5, 95],
    ];
    const h = homography(square, tilted);
    square.forEach((p, i) => {
      const [x, y] = applyHomography(h, p[0], p[1]);
      expect(x).toBeCloseTo(tilted[i]![0], 6);
      expect(y).toBeCloseTo(tilted[i]![1], 6);
    });
  });

  it("4点が一直線に並ぶと解けない", () => {
    expect(() =>
      homography(square, [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
      ]),
    ).toThrow();
  });
});

describe("outputSize", () => {
  it("向かい合う辺の長さの平均を、縦・横にする", () => {
    expect(
      outputSize(
        [
          [0, 0],
          [300, 0],
          [320, 400],
          [-20, 400],
        ],
        4000,
      ),
    ).toEqual({ width: 320, height: Math.round((400 + Math.hypot(20, 400)) / 2) });
  });

  it("長い辺が上限を超えるときは、縦横比を保って縮める", () => {
    expect(outputSize(square.map(([x, y]) => [x * 40, y * 20]) as unknown as Quad, 1600)).toEqual({ width: 1600, height: 800 });
  });
});

describe("initialQuad / isValidQuad", () => {
  it("初期位置は、内側に余白を取った長方形", () => {
    expect(initialQuad(1000, 500)).toEqual([
      [80, 40],
      [920, 40],
      [920, 460],
      [80, 460],
    ]);
    expect(isValidQuad(initialQuad(1000, 500))).toBe(true);
  });

  it("ねじれた四角形(点が入れ替わった)は補正できない", () => {
    expect(
      isValidQuad([
        [0, 0],
        [100, 100],
        [100, 0],
        [0, 100],
      ]),
    ).toBe(false);
    expect(
      isValidQuad([
        [0, 0],
        [0, 100],
        [100, 100],
        [100, 0],
      ]),
    ).toBe(false); // 反時計回り
  });
});

describe("warpPixels", () => {
  // 左半分が黒、右半分が白の 4x4 の画像。
  const src = { width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4) };
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const v = x < 2 ? 0 : 255;
      src.data.set([v, v, v, 255], (y * 4 + x) * 4);
    }

  it("画像全体を同じ大きさへ写すと、元の画像のまま", () => {
    const out = warpPixels(
      src,
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ],
      4,
      4,
    );
    expect(Array.from(out)).toEqual(Array.from(src.data));
  });

  it("右半分だけを切り出すと、すべて白", () => {
    const out = warpPixels(
      src,
      [
        [2, 0],
        [4, 0],
        [4, 4],
        [2, 4],
      ],
      2,
      4,
    );
    expect(Array.from(out).every((v) => v === 255)).toBe(true);
  });

  it("画像の外にはみ出た部分は白にする", () => {
    const out = warpPixels(
      src,
      [
        [-4, 0],
        [0, 0],
        [0, 4],
        [-4, 4],
      ],
      4,
      4,
    );
    expect(out[0]).toBe(255);
  });
});

describe("fitWithin", () => {
  it("長い辺を上限に収め、小さい画像は拡大しない", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 });
  });
});
