import { describe, expect, it } from "vitest";
import { PHOTO_BUCKET, visitPhotoPath } from "./photoPath";

describe("visitPhotoPath", () => {
  it("<記録した人>/<場所>/<記録>/<写真>.jpg の形(DB の制約と同じ)", () => {
    expect(visitPhotoPath("u", "p", "v", "x")).toBe("u/p/v/x.jpg");
    expect(visitPhotoPath("u", "p", "v", "x").split("/")).toHaveLength(4);
  });
  it("バケットは tabi-photos", () => {
    expect(PHOTO_BUCKET).toBe("tabi-photos");
  });
});
