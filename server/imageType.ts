// Identify an image from its leading bytes, so a claimed Content-Type (which
// the client controls) cannot smuggle HTML or anything else into a public bucket.
// SVG is deliberately not recognised: it can carry script.

export type ImageType = "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "image/avif";

/** How many leading bytes `detectImageType` needs to look at. */
export const SNIFF_BYTES = 4096;

const ascii = (b: Uint8Array, at: number, text: string) =>
  b.length >= at + text.length && [...text].every((c, i) => b[at + i] === c.charCodeAt(0));

export function detectImageType(b: Uint8Array): ImageType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return "image/gif";
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "image/webp";
  if (isAvif(b)) return "image/avif";
  return null;
}

// ISO-BMFF: [size:4]["ftyp"][major:4][minor:4][compatible brands:4 each...].
function isAvif(b: Uint8Array): boolean {
  if (b.length < 16 || !ascii(b, 4, "ftyp")) return false;
  const size = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  // 0 and 1 mean "to end of file" and "64-bit size"; neither is valid here.
  if (size < 16 || size > b.length) return false;
  for (let at = 8; at + 4 <= size; at += 4) {
    if (at === 12) continue; // minor version, not a brand
    if (ascii(b, at, "avif") || ascii(b, at, "avis")) return true;
  }
  return false;
}
