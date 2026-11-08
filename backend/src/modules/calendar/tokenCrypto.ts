import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../../config/env.js";

const FORMAT_VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;

function loadKey(): Buffer | null {
    if (!env.CALENDAR_TOKEN_KEY) return null;
    const key = Buffer.from(env.CALENDAR_TOKEN_KEY, "base64");
    return key.length === KEY_BYTES ? key : null;
}

export function isTokenEncryptionConfigured(): boolean {
    return loadKey() !== null;
}

function requireKey(): Buffer {
    const key = loadKey();
    if (!key) throw new Error("CALENDAR_TOKEN_KEY must be 32 bytes encoded as base64");
    return key;
}

/** AES-256-GCM, stored as version:iv:authTag:ciphertext (base64 parts). */
export function encryptToken(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", requireKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

    return [
        FORMAT_VERSION,
        iv.toString("base64"),
        cipher.getAuthTag().toString("base64"),
        ciphertext.toString("base64"),
    ].join(":");
}

/** Throws when the value was tampered with or encrypted under another key. */
export function decryptToken(stored: string): string {
    const [version, iv, authTag, ciphertext] = stored.split(":");
    if (version !== FORMAT_VERSION || !iv || !authTag || ciphertext === undefined) {
        throw new Error("Unrecognised token format");
    }

    const decipher = createDecipheriv("aes-256-gcm", requireKey(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(authTag, "base64"));

    return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64")),
        decipher.final(),
    ]).toString("utf8");
}
