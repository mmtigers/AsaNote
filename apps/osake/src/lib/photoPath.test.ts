import { describe, expect, it } from "vitest";
import { tastingPhotoPath } from "./photoPath";

describe("tastingPhotoPath", () => {
  it("<人>/<お酒>/<記録>.jpg の形(DB の制約と同じ)", () => {
    expect(tastingPhotoPath("u1", "d1", "t1")).toBe("u1/d1/t1.jpg");
  });
});
