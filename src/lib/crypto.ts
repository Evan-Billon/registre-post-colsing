import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { requireEnv } from "./env";

function fileKey(): Buffer {
  const key = Buffer.from(requireEnv("FILE_ENCRYPTION_KEY"), "base64");
  if (key.length !== 32) throw new Error("FILE_ENCRYPTION_KEY doit faire 32 octets encodés en base64.");
  return key;
}

/** Chiffrement AES-256-GCM. Format : iv (12 o) | tag (16 o) | données chiffrées. */
export function encrypt(plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", fileKey(), iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

export function decrypt(payload: Buffer): Buffer {
  const iv = payload.subarray(0, 12);
  const tag = payload.subarray(12, 28);
  const decipher = createDecipheriv("aes-256-gcm", fileKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
}

export function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sign(value: string): string {
  return createHmac("sha256", requireEnv("AUTH_SECRET")).update(value).digest("base64url");
}

export function verifySignature(value: string, signature: string): boolean {
  const expected = Buffer.from(sign(value));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}
