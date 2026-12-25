/**
 * Student photo checks. The type is taken from the file's first bytes, never from
 * its name or the browser's claim, so only real JPEG, PNG and WebP images are kept.
 */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

export type Photo = { contentType: "image/jpeg" | "image/png" | "image/webp"; data: Buffer };

export function sniffImage(b: Uint8Array): Photo["contentType"] | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** null = no photo chosen; { error } = unusable file. */
export async function readPhoto(value: FormDataEntryValue | null): Promise<Photo | { error: string } | null> {
  if (!value || typeof value === "string" || value.size === 0) return null;
  if (value.size > PHOTO_MAX_BYTES) return { error: "The photo is larger than 2 MB. Choose a smaller one." };
  const data = Buffer.from(await value.arrayBuffer());
  const contentType = sniffImage(data);
  if (!contentType) return { error: "Use a JPEG, PNG or WebP photo." };
  return { contentType, data };
}
