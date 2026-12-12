// 産地の地図データを作る(docs/SPEC.md §7)。実行: node scripts/build-maps.mjs → src/data/maps.json(国)・packages/core/src/map/japanMap.json(日本)
// 日本は jpn-atlas(国土地理院の地球地図日本。BSD-3-Clause)、国は world-atlas(Natural Earth。ISC)。
// 表示のときに地図ライブラリは使わず、ここで SVG のパスにして同梱する。
// 国の中の産地の点は、実行時に同じメルカトル図法で置けるよう、国ごとの投影の値(scale・tx・ty)も持つ。
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoArea, geoBounds, geoIdentity, geoMercator, geoPath } from "d3-geo";
import polygonClipping from "polygon-clipping";
import { feature } from "topojson-client";
import { presimplify, quantile, simplify } from "topojson-simplify";

const require = createRequire(import.meta.url);
const japanTopo = JSON.parse(readFileSync(require.resolve("jpn-atlas/japan/japan.json"), "utf8"));
const worldTopo = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8"));

const COUNTRY_IDS = [
  "250", "380", "724", "276", "620", "826", "372", "840", "124", "484", "152", "032", "036", "554", "710",
  "056", "528", "203", "040", "348", "300", "268", "156", "410", "158", "764", "356",
];

/** d3 は、外の輪が時計回りの多角形を前提にする。逆向き(球の裏側を指す)の多角形は、輪を逆順にして向きをそろえる。 */
function rewind(geo) {
  const polys = geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates];
  const fixed = polys.map((rings) => (geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI ? rings.map((r) => [...r].reverse()) : rings));
  return { type: "MultiPolygon", coordinates: fixed };
}

const round = (n) => Math.round(n * 10) / 10;

/** パスの数字を小数1桁にそろえ、小さすぎる島(面積が小さい)を落とす。 */
function pathOf(projection, geo, minArea = 2) {
  const path = geoPath(projection).digits(1);
  const polys = geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates];
  let d = "";
  for (const coordinates of polys) {
    const part = { type: "Polygon", coordinates };
    if (path.area(part) < minArea) continue;
    d += path(part);
  }
  return d;
}

function bounds(projection, geo) {
  const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(geo);
  return [round(x0), round(y0), round(x1), round(y1)];
}

/** Douglas–Peucker 法で、画面の座標の線を間引く(許す誤差 epsilon はピクセル)。 */
function simplifyRing(points, epsilon) {
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  // 閉じた輪は、始点と終点が同じで基準の線が引けないので、始点からいちばん遠い点で二つに分けて始める。
  let mid = 1;
  let farthest = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const dist = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (dist > farthest) {
      farthest = dist;
      mid = i;
    }
  }
  keep[mid] = true;
  const stack = [[0, mid], [mid, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = -1;
    let max = epsilon;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i];
      const dist = Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / len;
      if (dist > max) {
        max = dist;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = true;
      stack.push([a, far], [far, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const ringArea = (pts) => Math.abs(pts.reduce((sum, [x, y], i) => sum + (pts[(i + 1) % pts.length][0] * y - x * pts[(i + 1) % pts.length][1]), 0) / 2);

/** 日本の県: 画面の座標にして、輪ごとに間引く。小さな島は落とす。 */
function planarPath(projection, geo, minArea) {
  const polys = geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates];
  let d = "";
  for (const rings of polys) {
    const outer = simplifyRing(rings[0].map((c) => projection(c)), 0.35);
    if (outer.length < 4 || ringArea(outer) < minArea) continue;
    for (const ring of rings) {
      const pts = ring === rings[0] ? outer : simplifyRing(ring.map((c) => projection(c)), 0.35);
      if (pts.length < 4) continue;
      d += "M" + pts.slice(0, -1).map(([x, y]) => `${round(x)},${round(y)}`).join("L") + "Z";
    }
  }
  return d;
}

// ---- 日本 ----
// 都道府県は、順番がそのまま JIS の番号(01〜47)。沖縄は遠いので、左下に小さな枠で置く。
// 国土地理院のデータは細かすぎる(1.3MB)ので、画面の座標に直してから、線を間引いて軽くする(simplifyRing)。
const lighten = (topo, keep) => {
  const pre = presimplify(topo);
  return simplify(pre, quantile(pre, keep));
};
// jpn-atlas は、すでに平面(方位角正積図法)に投影された SVG の座標。地図の投影はせず、枠に合わせて拡大だけする。
const prefs = feature(japanTopo, japanTopo.objects.prefectures).features.map((f, i) => ({ ...f, id: String(i + 1).padStart(2, "0") }));
if (prefs.length !== 47) throw new Error(`都道府県が ${prefs.length} 件(47 件のはず)`);
const JAPAN_W = 500;
const JAPAN_H = 560;
const mainCollection = { type: "FeatureCollection", features: prefs.slice(0, 46) };
const mainProjection = geoIdentity().fitExtent([[10, 10], [JAPAN_W - 10, JAPAN_H - 10]], mainCollection);
const okinawa = prefs[46];
const okinawaProjection = geoIdentity().fitExtent([[24, JAPAN_H - 96], [110, JAPAN_H - 24]], okinawa);
const japan = { w: JAPAN_W, h: JAPAN_H, prefs: {} };
prefs.forEach((f, i) => {
  const id = f.id;
  const projection = i === 46 ? okinawaProjection : mainProjection;
  japan.prefs[id] = { d: planarPath(projection, f.geometry, 1), bb: bounds(projection, f.geometry) };
});

// ---- 国 ----
// presimplify / simplify は渡した地図を書き換えるので、間引く前の形は読み直して持つ。
const worldRawTopo = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8"));
const worldLight = lighten(worldTopo, 0.25);
const world = feature(worldLight, worldLight.objects.countries).features;
// 同じ番号の地物が2つある国がある(オーストラリアと、その領土の島)。最初のもの(本体)を使う。
const indexById = (features) => {
  const map = new Map();
  for (const f of features) {
    const id = String(f.id).padStart(3, "0");
    if (!map.has(id)) map.set(id, f);
  }
  return map;
};
const byIdLight = indexById(world);
const byIdRaw = indexById(feature(worldRawTopo, worldRawTopo.objects.countries).features);
// 間引くと、輪が1本の弧だけの国(オーストラリアなど)が点に潰れることがある。潰れたら、間引く前の形を使う。
const extent = (f) => {
  const [[x0, y0], [x1, y1]] = geoBounds(f);
  return (x1 - x0) * (y1 - y0);
};
const byId = new Map([...byIdLight].map(([id, f]) => [id, extent(f) >= extent(byIdRaw.get(id)) * 0.5 ? f : byIdRaw.get(id)]));

// スコットランド: イギリスの地図を、イングランドとの境(ソルウェー湾〜ベリック)より北で切り出す。
const BORDER = [[-10, 54.9], [-3.6, 54.97], [-3.05, 54.99], [-2.7, 55.1], [-2.35, 55.35], [-2.15, 55.62], [-2.0, 55.8], [-1.5, 55.9], [-1.5, 61.5], [-10, 61.5], [-10, 54.9]];
function scotlandOf(uk) {
  const polys = uk.geometry.type === "MultiPolygon" ? uk.geometry.coordinates : [uk.geometry.coordinates];
  const out = polygonClipping.intersection(polys, [[BORDER]]);
  return rewind({ type: "MultiPolygon", coordinates: out });
}

/** 本土から遠い島(海外領など)で地図が小さくならないよう、国ごとに決めた範囲の外の部分は除く。 */
const KEEP_BOX = {
  "250": [-6, 41, 10, 51.5],
  "724": [-10, 35.5, 5, 44],
  "620": [-10, 36.5, -6, 42.5],
  "840": [-125, 24, -66, 50],
  "124": [-142, 41, -52, 84],
  "528": [3, 50.5, 7.5, 54],
  "826": [-9, 49.5, 2, 61],
  "152": [-76, -56, -66, -17],
};
function mainland(geo, id) {
  const keep = KEEP_BOX[id];
  if (!keep) return geo;
  const polys = geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates];
  const inside = (poly) => poly[0].some(([lon, lat]) => lon >= keep[0] && lon <= keep[2] && lat >= keep[1] && lat <= keep[3]);
  return { type: "MultiPolygon", coordinates: polys.filter(inside) };
}

const SIZE = 420;
const countries = {};
function addCountry(id, geo) {
  const feat = { type: "Feature", properties: {}, geometry: geo };
  const projection = geoMercator().fitExtent([[8, 8], [SIZE - 8, SIZE - 8]], feat);
  const [tx, ty] = projection.translate();
  countries[id] = { w: SIZE, h: SIZE, d: pathOf(projection, geo, 1.5), scale: round(projection.scale()), tx: round(tx), ty: round(ty), bb: bounds(projection, geo) };
}
for (const id of COUNTRY_IDS) {
  const f = byId.get(id);
  if (!f) throw new Error(`world-atlas に国がありません: ${id}`);
  addCountry(id, mainland(f.geometry, id));
}
addCountry("sct", scotlandOf(byId.get("826")));

// 日本(都道府県)の地図は共通データ(@note/core/map/japan)。ここには国の地図だけを置く。
const out = { countries, source: "jpn-atlas(国土地理院 地球地図日本、BSD-3-Clause)/ world-atlas(Natural Earth、ISC)" };
writeFileSync(new URL("../src/data/maps.json", import.meta.url), JSON.stringify(out));
writeFileSync(new URL("../../../packages/core/src/map/japanMap.json", import.meta.url), JSON.stringify(japan));
console.log("maps.json", JSON.stringify(out).length, "bytes / core japanMap.json", JSON.stringify(japan).length, "bytes");
