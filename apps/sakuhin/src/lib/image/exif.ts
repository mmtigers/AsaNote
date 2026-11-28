// 写真(JPEG)の撮影日時(Exif の DateTimeOriginal)を読む(docs/SPEC.md §5.3: 端末の写真から選んだら、撮影日を制作日の既定にする)。
// 画像そのものは読まず、ファイルの先頭(Exif は先頭近くにある)だけを見る。読めない・無いときは null。
// HEIC など JPEG 以外は対象外(null)。

const HEAD_BYTES = 256 * 1024;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_DATE_TIME = 0x0132;

/** "YYYY:MM:DD HH:MM:SS" → "YYYY-MM-DD"。形が違えば null。 */
export function exifDateToIso(value: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(value.trim());
  if (!m || m[1] === "0000") return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let s = "";
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

/** TIFF(Exif の本体)の中から、IFD のタグの値(ASCII)か、別の IFD への位置を読む。 */
function findTag(view: DataView, tiff: number, ifd: number, tag: number, little: boolean): { ascii?: string; offset?: number } | null {
  if (ifd + 2 > view.byteLength) return null;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > view.byteLength) return null;
    if (view.getUint16(entry, little) !== tag) continue;
    const type = view.getUint16(entry + 2, little);
    const n = view.getUint32(entry + 4, little);
    if (type === 2) {
      const at = n > 4 ? tiff + view.getUint32(entry + 8, little) : entry + 8;
      return { ascii: readAscii(view, at, n) };
    }
    return { offset: tiff + view.getUint32(entry + 8, little) };
  }
  return null;
}

/** JPEG のバイト列から撮影日("YYYY-MM-DD")を読む。 */
export function parseExifDate(buffer: ArrayBuffer): string | null {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
  let pos = 2;
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return null;
    const marker = view.getUint8(pos + 1);
    const size = view.getUint16(pos + 2);
    if (marker === 0xda || marker === 0xd9) return null; // 画像の本体に入ったら終わり
    if (marker === 0xe1 && readAscii(view, pos + 4, 4) === "Exif") {
      const tiff = pos + 10;
      if (tiff + 8 > view.byteLength) return null;
      const order = view.getUint16(tiff);
      const little = order === 0x4949;
      if (!little && order !== 0x4d4d) return null;
      const ifd0 = tiff + view.getUint32(tiff + 4, little);
      const exifIfd = findTag(view, tiff, ifd0, TAG_EXIF_IFD, little)?.offset;
      const original = exifIfd !== undefined ? findTag(view, tiff, exifIfd, TAG_DATE_TIME_ORIGINAL, little)?.ascii : undefined;
      const fallback = findTag(view, tiff, ifd0, TAG_DATE_TIME, little)?.ascii;
      const value = original ?? fallback;
      return value ? exifDateToIso(value) : null;
    }
    pos += 2 + size;
  }
  return null;
}

export async function readPhotoDate(file: Blob): Promise<string | null> {
  try {
    return parseExifDate(await file.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    return null;
  }
}
