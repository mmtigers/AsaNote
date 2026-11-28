import { describe, expect, it } from "vitest";
import { exifDateToIso, parseExifDate } from "./exif";

// 最小の JPEG(SOI + APP1 Exif + SOS)を作る。IFD0 に Exif IFD への位置、Exif IFD に DateTimeOriginal。
function jpegWithExif(date: string | null, little: boolean, withDateTimeOnly = false): ArrayBuffer {
  const tiff: number[] = [];
  const u16 = (v: number) => (little ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number) => (little ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24] : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
  const ascii = date ? [...date].map((c) => c.charCodeAt(0)).concat(0) : [];
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  // IFD0 at 8: 1 entry
  const ifd0Entries = 1;
  const ifd0Size = 2 + ifd0Entries * 12 + 4;
  const exifIfdAt = 8 + ifd0Size;
  const exifIfdSize = 2 + 12 + 4;
  const dataAt = exifIfdAt + exifIfdSize;
  if (withDateTimeOnly) {
    tiff.push(...u16(1), ...u16(0x0132), ...u16(2), ...u32(ascii.length), ...u32(dataAt), ...u32(0));
    while (tiff.length < dataAt) tiff.push(0);
  } else {
    tiff.push(...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfdAt), ...u32(0));
    tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(ascii.length), ...u32(dataAt), ...u32(0));
  }
  tiff.push(...ascii);
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const bytes = [0xff, 0xd8, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 0xff, ...app1, 0xff, 0xda, 0, 2];
  return new Uint8Array(bytes).buffer;
}

describe("parseExifDate", () => {
  it("撮影日時(DateTimeOriginal)を読む(バイト順が逆でも)", () => {
    expect(parseExifDate(jpegWithExif("2026:11:20 18:30:05", true))).toBe("2026-11-20");
    expect(parseExifDate(jpegWithExif("2025:04:02 09:00:00", false))).toBe("2025-04-02");
  });

  it("DateTimeOriginal が無ければ、DateTime を使う", () => {
    expect(parseExifDate(jpegWithExif("2026:01:05 10:00:00", true, true))).toBe("2026-01-05");
  });

  it("JPEG でない・Exif が無いときは null", () => {
    expect(parseExifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull();
    expect(parseExifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer)).toBeNull();
  });
});

describe("exifDateToIso", () => {
  it("形が違う・空の日付は null", () => {
    expect(exifDateToIso("0000:00:00 00:00:00")).toBeNull();
    expect(exifDateToIso("2026-11-20")).toBeNull();
  });
});
