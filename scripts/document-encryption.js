/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/document-encryption.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// Client-side AES-256-GCM encryption contract for private Ziidi Assist documents.
// The server only ever receives sealed ciphertext. It never sees plaintext and never
// holds key material. Mirrors the native CryptoKit AES256GCM contract.
"use strict";

const AES_GCM = "AES-256-GCM";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const SEALED_PREFIX = "v1:";

function toB64(bytes) { return Buffer.from(bytes).toString("base64"); }
function fromB64(value) {
  const text = String(value || "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) { throw new Error("Encrypted bytes are not valid base64."); }
  const decoded = Buffer.from(text, "base64");
  if (decoded.toString("base64") !== text.replace(/=+$/, "")) { throw new Error("Encrypted bytes are not valid base64."); }
  return decoded;
}

function fromB64ToBuffer(value) { return fromB64(value); }

function toHex(bytes) { return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join(""); }

async function deriveKey(secret) {
  // 256-bit key required for AES-256-GCM. Callers pass the per-user derived key material.
  const keyBytes = typeof secret === "string" ? new TextEncoder().encode(secret) : secret;
  if (!keyBytes || keyBytes.byteLength !== KEY_BYTES) {
    throw new Error("AES-256-GCM requires a 256-bit key.");
  }
  return await globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function gcmNonce() {
  return crypto.getRandomValues(new Uint8Array(IV_BYTES));
}

async function encrypt(plaintext, key) {
  const keyMaterial = await deriveKey(key);
  const nonce = gcmNonce();
  const cipher = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, keyMaterial, plaintext);
  const cipherBytes = new Uint8Array(await cipher);
  const sealed = new Uint8Array(cipherBytes.length + IV_BYTES);
  sealed.set(cipherBytes, IV_BYTES);
  sealed.set(nonce, 0);
  return SEALED_PREFIX + toB64(sealed);
}

async function decrypt(sealed, key) {
  const payload = String(sealed || "");
  if (!payload.startsWith(SEALED_PREFIX)) { throw new Error("Sealed document format is invalid."); }
  const buffer = fromB64ToBuffer(payload.slice(SEALED_PREFIX.length));
  if (buffer.byteLength < IV_BYTES) { throw new Error("Sealed document is truncated."); }
  const nonce = buffer.slice(0, IV_BYTES);
  const ciphertext = buffer.slice(IV_BYTES);
  const keyMaterial = await deriveKey(key);
  const plain = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, keyMaterial, ciphertext);
  return new Uint8Array(plain);
}

async function encryptWithStringKey(plaintext, keyText) { return encrypt(plaintext, keyText); }
async function decryptWithStringKey(sealed, keyText) { return decrypt(sealed, keyText); }

module.exports = {
  AES_GCM, KEY_BYTES, IV_BYTES, SEALED_PREFIX, toB64, fromB64, toHex,
  encrypt, decrypt, encryptWithStringKey, decryptWithStringKey
};
