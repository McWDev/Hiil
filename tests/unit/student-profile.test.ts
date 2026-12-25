import { describe, expect, it } from "vitest";
import { ORPHAN_STATUS_LABEL, ageOn, labelOf } from "@/src/modules/students/rules";
import { PHOTO_MAX_BYTES, readPhoto, sniffImage } from "@/src/modules/students/photo";

describe("ageOn", () => {
  it("counts whole years, birthday included", () => {
    expect(ageOn("2012-12-25", "2026-12-25")).toBe(14);
    expect(ageOn("2012-12-26", "2026-12-25")).toBe(13);
    expect(ageOn("2026-01-01", "2026-12-25")).toBe(0);
  });
  it("is null for missing, malformed or future dates", () => {
    expect(ageOn(null, "2026-12-25")).toBeNull();
    expect(ageOn("12/03/2012", "2026-12-25")).toBeNull();
    expect(ageOn("2030-01-01", "2026-12-25")).toBeNull();
  });
});

describe("labelOf", () => {
  it("labels known choices and passes unknown values through", () => {
    expect(labelOf(ORPHAN_STATUS_LABEL, "BOTH_DECEASED")).toBe("Both parents deceased");
    expect(labelOf(ORPHAN_STATUS_LABEL, "OTHER")).toBe("OTHER");
    expect(labelOf(ORPHAN_STATUS_LABEL, null)).toBeNull();
  });
});

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

describe("photo", () => {
  it("detects the type from the bytes", () => {
    expect(sniffImage(png)).toBe("image/png");
    expect(sniffImage(jpeg)).toBe("image/jpeg");
    expect(sniffImage(webp)).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
  it("ignores an empty file input and rejects fakes and oversize files", async () => {
    expect(await readPhoto(null)).toBeNull();
    expect(await readPhoto(new File([], ""))).toBeNull();
    expect(await readPhoto(new File(["<html>"], "a.png", { type: "image/png" }))).toEqual({ error: expect.stringContaining("JPEG, PNG or WebP") });
    expect(await readPhoto(new File([new Uint8Array(PHOTO_MAX_BYTES + 1)], "big.jpg"))).toEqual({ error: expect.stringContaining("2 MB") });
    expect(await readPhoto(new File([png], "p.png"))).toMatchObject({ contentType: "image/png" });
  });
});
