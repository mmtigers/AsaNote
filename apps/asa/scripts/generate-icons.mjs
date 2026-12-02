#!/usr/bin/env node
// design/badge.svg から、通知バッジ(public/icons/badge-96.png)を書き出す。
//   node scripts/generate-icons.mjs
// アプリアイコン(icon-192 など)の原本 SVG は無く、PNG を直接置いている(ここでは作らない)。
// sharp は Next.js が画像最適化で依存しているものを使う(package.json には追加しない)。
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile(new URL("../design/badge.svg", import.meta.url));

// 背景は透明、図柄は白。Android は透明度だけを見て単色で描く。
const png = await sharp(svg, { density: 384 }).resize(96, 96).png({ compressionLevel: 9 }).toBuffer();
await writeFile(new URL("../public/icons/badge-96.png", import.meta.url), png);
console.log(`public/icons/badge-96.png (96x96, ${png.length} bytes)`);
