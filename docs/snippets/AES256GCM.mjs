/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/snippets/AES256GCM.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// Verified additive documentation example; not wired into the application.
// Node 18+ or browser WebCrypto. Supply a 32-byte secret key; never hardcode keys.
import { randomBytes, webcrypto } from "node:crypto";

const subtle = globalThis.crypto?.subtle ?? webcrypto.subtle;
const SCHEME = "AES-256-GCM"; // 256-bit key; WebCrypto algorithm name is AES-GCM
const WEBCRYPTO_ALG = "AES-GCM";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const PREFIX = "v1:";

async function importKey(secret) {
  const key = secret instanceof Uint8Array ? secret : new Uint8Array(secret);
  if (key.byteLength !== KEY_BYTES) throw new Error("AES-256-GCM requires a 32-byte key.");
  return subtle.importKey("raw", key, { name: WEBCRYPTO_ALG }, false, ["encrypt", "decrypt"]);
}

export async function encrypt(plaintext, secret) {
  const key = await importKey(secret);
  const nonce = randomBytes(IV_BYTES);
  const data = typeof plaintext === "string" ? new TextEncoder().encode(plaintext) : plaintext;
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: WEBCRYPTO_ALG, iv: nonce }, key, data));
  const sealed = new Uint8Array(IV_BYTES + ciphertext.byteLength);
  sealed.set(nonce, 0);
  sealed.set(ciphertext, IV_BYTES);
  return PREFIX + Buffer.from(sealed).toString("base64");
}

export async function decrypt(sealed, secret) {
  const text = String(sealed || "");
  if (!text.startsWith(PREFIX)) throw new Error("Sealed document format is invalid.");
  const buffer = Buffer.from(text.slice(PREFIX.length), "base64");
  if (buffer.byteLength < IV_BYTES + 16) throw new Error("Sealed document is truncated.");
  const key = await importKey(secret);
  const nonce = buffer.subarray(0, IV_BYTES);
  const ciphertext = buffer.subarray(IV_BYTES);
  const plaintext = await subtle.decrypt({ name: WEBCRYPTO_ALG, iv: nonce }, key, ciphertext);
  return new Uint8Array(plaintext);
}
