import "server-only";

/**
 * iPhone photos (HEIC) → JPEG, so every browser can show them and the rest of Looso only ever
 * stores JPEG/PNG/WebP/PDF. Pure JavaScript/WebAssembly decoder: no system libraries needed.
 */
export async function heicToJpeg(bytes: Buffer): Promise<Buffer> {
  const { default: convert } = await import("heic-convert");
  const out = await convert({ buffer: bytes, format: "JPEG", quality: 0.85 });
  return Buffer.from(out);
}
