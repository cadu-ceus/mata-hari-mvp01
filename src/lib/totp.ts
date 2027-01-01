import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./session";

/** 6-digit login codes from an authenticator app (RFC 6238: SHA-1, 30 seconds). */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 160 random bits, in the base32 form authenticator apps expect. */
export const newTotpSecret = () => Array.from(randomBytes(32), (b) => ALPHABET[b % 32]).join("");

function fromBase32(text: string) {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of text) {
    value = ((value << 5) | ALPHABET.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

export const totpStep = (now = Date.now()) => Math.floor(now / 30_000);

export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const at = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The time step a code belongs to, allowing one step of clock drift, or null. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (const step of [totpStep(now), totpStep(now) - 1, totpStep(now) + 1]) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

export const totpUri = (secret: string, email: string) =>
  `otpauth://totp/${encodeURIComponent(`Mata Hari:${email}`)}?secret=${secret}&issuer=${encodeURIComponent("Mata Hari")}`;

const key = () => createHash("sha256").update(`totp:${sessionSecret()}`).digest();

export function encryptSecret(secret: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}

export function decryptSecret(stored: string) {
  const raw = Buffer.from(stored, "base64");
  const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}
