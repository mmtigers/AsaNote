// 四隅合わせの補正(射影変換。docs/SPEC.md §5.2)。DOM や canvas に依存しない計算だけを置く(単体テストできるように)。
// 座標は画像のピクセル単位。四角形の点の順は、左上・右上・右下・左下。

export type Point = readonly [number, number];
export type Quad = readonly [Point, Point, Point, Point];

/** 3x3 の射影変換の行列(右下は 1)の、残り8つの値。 */
export type Homography = readonly [number, number, number, number, number, number, number, number];

// 8元の連立一次方程式を、部分ピボット付きのガウスの消去法で解く。
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r]![i]!) > Math.abs(a[pivot]![i]!)) pivot = r;
    if (Math.abs(a[pivot]![i]!) < 1e-12) throw new Error("degenerate quad");
    [a[i], a[pivot]] = [a[pivot]!, a[i]!];
    [b[i], b[pivot]] = [b[pivot]!, b[i]!];
    for (let r = i + 1; r < n; r++) {
      const f = a[r]![i]! / a[i]![i]!;
      for (let c = i; c < n; c++) a[r]![c]! -= f * a[i]![c]!;
      b[r]! -= f * b[i]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let c = i + 1; c < n; c++) s -= a[i]![c]! * x[c]!;
    x[i] = s / a[i]![i]!;
  }
  return x;
}

/** from の4点を to の4点へ写す射影変換。4点が一直線に並ぶなど解けないときは例外。 */
export function homography(from: Quad, to: Quad): Homography {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!;
    const [u, v] = to[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  return solve(a, b) as unknown as Homography;
}

export function applyHomography(h: Homography, x: number, y: number): Point {
  const w = h[6] * x + h[7] * y + 1;
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

const distance = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/**
 * 補正後の長方形の大きさ。向かい合う辺の長さの平均を縦・横にする(§5.2。用紙の規格には合わせない)。
 * 長い辺が maxEdge を超えるときは、縦横比を保って縮める。
 */
export function outputSize(quad: Quad, maxEdge: number): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  const width = (distance(tl, tr) + distance(bl, br)) / 2;
  const height = (distance(tl, bl) + distance(tr, br)) / 2;
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 点の初期位置: 画像の内側に、各辺の margin(割合)の余白を取った長方形(§5.2。自動の検出はしない)。 */
export function initialQuad(width: number, height: number, margin = 0.08): Quad {
  const x0 = width * margin;
  const y0 = height * margin;
  const x1 = width * (1 - margin);
  const y1 = height * (1 - margin);
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** 写真の四隅そのもの(何も切らない形)。補正済みの写真を直し直すときの、点の初期位置。 */
export function fullQuad(width: number, height: number): Quad {
  return initialQuad(width, height, 0);
}

/** 四角形が、ねじれていない(凸で、点の順が時計回り)か。ねじれた四角形では補正できない。 */
export function isValidQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i]!;
    const [bx, by] = quad[(i + 1) % 4]!;
    const [cx, cy] = quad[(i + 2) % 4]!;
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return sign > 0;
}

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * 元の画像の四角形 quad を、outW×outH の長方形へ引き伸ばす(双線形補間)。
 * 出力の各ピクセルから元の画像の位置を逆に求めるので、穴が開かない。四角形が画像の外にはみ出た部分は白にする。
 */
export function warpPixels(src: Pixels, quad: Quad, outW: number, outH: number): Uint8ClampedArray<ArrayBuffer> {
  const h = homography(
    [
      [0, 0],
      [outW, 0],
      [outW, outH],
      [0, outH],
    ],
    quad,
  );
  const out = new Uint8ClampedArray(new ArrayBuffer(outW * outH * 4));
  const { data, width: w, height: hgt } = src;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      // ピクセルの中心を写す。
      const [sx, sy] = applyHomography(h, x + 0.5, y + 0.5);
      const fx = sx - 0.5;
      const fy = sy - 0.5;
      const o = (y * outW + x) * 4;
      if (fx < -0.5 || fy < -0.5 || fx > w - 0.5 || fy > hgt - 0.5) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
        continue;
      }
      const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(hgt - 1, Math.floor(fy)));
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(hgt - 1, y0 + 1);
      const ax = Math.max(0, Math.min(1, fx - x0));
      const ay = Math.max(0, Math.min(1, fy - y0));
      for (let c = 0; c < 4; c++) {
        const p00 = data[(y0 * w + x0) * 4 + c]!;
        const p10 = data[(y0 * w + x1) * 4 + c]!;
        const p01 = data[(y1 * w + x0) * 4 + c]!;
        const p11 = data[(y1 * w + x1) * 4 + c]!;
        out[o + c] = (p00 * (1 - ax) + p10 * ax) * (1 - ay) + (p01 * (1 - ax) + p11 * ax) * ay;
      }
    }
  }
  return out;
}

/** 縦横比を保って、長い辺が maxEdge 以下になる大きさ(小さい画像は拡大しない)。 */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
