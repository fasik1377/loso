import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Field-level encryption for highly sensitive values (National ID numbers).
 * AES-256-GCM with a random 96-bit IV per value; output "v1:<base64(iv | tag | ciphertext)>".
 * Separate sub-keys (HKDF) are used for encryption and for the duplicate-detection HMAC.
 * The master key comes from DATA_ENCRYPTION_KEY (32 bytes, base64). Never log decrypted values.
 */
function masterKey(): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (!raw) throw new AppError("Secure storage is not configured (DATA_ENCRYPTION_KEY is missing). Please contact support.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new AppError("Secure storage is misconfigured (DATA_ENCRYPTION_KEY must be 32 bytes, base64).");
  return key;
}

function subKey(purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterKey(), Buffer.alloc(0), `looso:${purpose}`, 32));
}

export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey("field-encryption"), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64")}`;
}

export function decryptField(stored: string): string {
  if (!stored.startsWith("v1:")) throw new AppError("Unreadable protected value.");
  const buf = Buffer.from(stored.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", subKey("field-encryption"), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}

/** Deterministic keyed fingerprint: equal inputs give equal hashes, without storing the value. */
export function keyedHash(value: string): string {
  return createHmac("sha256", subKey("lookup-hash")).update(value).digest("hex");
}
