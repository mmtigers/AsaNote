// 市区町村の境界データから、県ごとの SVG の道筋を作る(docs/SPEC.md §9.5)。結果は src/data/cityMaps/NN.json にコミットする。
//
// 元データ: スマートニュース メディア研究所 smartnews-smri/japan-topography の
//   data/municipality/geojson/s0010/N03-21_NN_210101.json(国土交通省 国土数値情報「行政区域」を1%に簡略化したもの)。
// 使い方: node scripts/build-city-maps.mjs <japan-topography の clone のパス>
// 市町村合併のたびに、新しい元データで作り直す(年1回の見直しでよい)。
//
// 変換のきまり:
//  - 県ごとに、最大の辺が SIZE(300)になる大きさ。経度は緯度の cos で補正する(東西が広がりすぎないように)。
//  - 政令指定都市の区は、市にまとめる(名前は N03_003 の「神戸市」。コードは区のコードの下2桁を 00 にしたもの)。東京23区は区のまま。
//  - 細かすぎる島・点は落とす(ただし、どの市区町村も、いちばん大きい1つは残す)。
//  - 東京都は、本土(北緯35.3度より北)だけで大きさを決める。島(伊豆・小笠原)は地図に描かず、一覧にだけ残す(d なし)。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SIZE = 300;
const MIN_AREA = 0.6; // この面積(描く大きさでの平方単位)より小さい島は落とす
const TOKYO_MAINLAND_MIN_LAT = 35.3;

const src = process.argv[2];
if (!src) {
  console.error("使い方: node scripts/build-city-maps.mjs <japan-topography の clone のパス>");
  process.exit(1);
}
const outDir = new URL("../src/data/cityMaps/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a / 2);
};

let totalBytes = 0;
let totalCities = 0;
for (let n = 1; n <= 47; n++) {
  const id = String(n).padStart(2, "0");
  const gj = JSON.parse(readFileSync(join(src, `data/municipality/geojson/s0010/N03-21_${id}_210101.json`), "utf8"));

  // 1. 市区町村ごとにまとめる(政令指定都市の区は市へ)
  /** @type {Map<string, { code: string, name: string, polys: number[][][][] }>} */
  const groups = new Map();
  for (const f of gj.features) {
    const p = f.properties;
    const ward = typeof p.N03_003 === "string" && p.N03_003.endsWith("市") && typeof p.N03_004 === "string" && p.N03_004.endsWith("区");
    const name = ward ? p.N03_003 : p.N03_004;
    const code = ward ? `${String(p.N03_007).slice(0, 3)}00` : String(p.N03_007);
    if (!name || !code || name === "所属未定地" || !code.startsWith(id)) continue; // 所属未定地(境界が決まっていない埋立地など)は含めない
    const g = groups.get(code) ?? { code, name, polys: [] };
    const geom = f.geometry;
    if (geom?.type === "Polygon") g.polys.push(geom.coordinates);
    else if (geom?.type === "MultiPolygon") g.polys.push(...geom.coordinates);
    groups.set(code, g);
  }

  // 2. 大きさを決める範囲(東京は本土だけ)
  const keep = (poly) => (id === "13" ? poly[0].some(([, lat]) => lat >= TOKYO_MAINLAND_MIN_LAT) : true);
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const g of groups.values()) {
    for (const poly of g.polys) {
      if (!keep(poly)) continue;
      for (const [lon, lat] of poly[0]) {
        minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      }
    }
  }
  const cos = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const wRaw = (maxLon - minLon) * cos;
  const hRaw = maxLat - minLat;
  const k = SIZE / Math.max(wRaw, hRaw);
  const W = Math.round(wRaw * k * 10) / 10;
  const H = Math.round(hRaw * k * 10) / 10;
  const px = (lon) => (lon - minLon) * cos * k;
  const py = (lat) => (maxLat - lat) * k;
  const fmt = (v) => String(Math.round(v * 10) / 10);

  // 3. 道筋にする
  const cities = [];
  for (const g of [...groups.values()].sort((a, b) => a.code.localeCompare(b.code))) {
    const polys = g.polys.filter(keep).map((poly) => poly.map((ring) => ring.map(([lon, lat]) => [px(lon), py(lat)])));
    if (polys.length === 0) {
      cities.push({ c: g.code, n: g.name });
      continue;
    }
    const sized = polys.map((poly) => ({ poly, area: ringArea(poly[0]) })).sort((a, b) => b.area - a.area);
    const shown = sized.filter((s, i) => i === 0 || s.area >= MIN_AREA);
    let d = "";
    for (const { poly } of shown) {
      for (const ring of poly) {
        const pts = [];
        for (const [x, y] of ring) {
          const s = `${fmt(x)} ${fmt(y)}`;
          if (pts[pts.length - 1] !== s) pts.push(s);
        }
        if (pts.length >= 3) d += `M${pts.join("L")}Z`;
      }
    }
    // 名前を出す位置: いちばん大きい島の外側の枠の真ん中
    const xs = shown[0].poly[0].map((p) => p[0]);
    const ys = shown[0].poly[0].map((p) => p[1]);
    const p = [Math.round(((Math.min(...xs) + Math.max(...xs)) / 2) * 10) / 10, Math.round(((Math.min(...ys) + Math.max(...ys)) / 2) * 10) / 10];
    cities.push({ c: g.code, n: g.name, d, p });
  }

  const body = JSON.stringify({ w: W, h: H, cities });
  writeFileSync(join(outDir, `${id}.json`), body + "\n");
  totalBytes += body.length;
  totalCities += cities.length;
}
console.log(`47県 / ${totalCities} 市区町村 / 合計 ${(totalBytes / 1024).toFixed(0)}KB`);
