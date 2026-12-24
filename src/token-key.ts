import { ECDH } from "node:crypto";

export type EncKey = { v: 1; p256dh: string; auth: string };

type TokenKeyRepository = {
  insert(row: Record<string, unknown>): Promise<unknown>;
  findOneBy(where: { token: string; os: string }): Promise<{ p256dh: string; auth: string } | null>;
};

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** The key is set once and for good, so one that nothing can be encrypted to must not get in. */
export function parseEncKey(enc: unknown): EncKey | null {
  const { v, p256dh, auth } = (enc ?? {}) as Record<string, unknown>;
  if (v !== 1 || typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (p256dh.length !== 87 || auth.length !== 22 || !BASE64URL.test(p256dh) || !BASE64URL.test(auth)) return null;
  const point = Buffer.from(p256dh, "base64url");
  if (point[0] !== 4) return null; // uncompressed point
  try {
    ECDH.convertKey(point, "prime256v1"); // throws unless the point is on the curve
  } catch (_) {
    return null;
  }
  return { v, p256dh, auth };
}

/**
 * A key is set once per token and never replaced: Apple and Google know the token too, so anything
 * that lets a device change the key would let them do the same. The unique index makes it atomic.
 */
export async function registerTokenKey(repository: TokenKeyRepository, token: string, os: string, key: EncKey, endpoint?: string): Promise<"stored" | "same" | "conflict"> {
  try {
    await repository.insert({ token, os, v: key.v, p256dh: key.p256dh, auth: key.auth, ...(endpoint ? { endpoint } : {}) });
    return "stored";
  } catch (error) {
    if (error?.code !== "ER_DUP_ENTRY") throw error;
  }
  const stored = await repository.findOneBy({ token, os });
  return stored?.p256dh === key.p256dh && stored?.auth === key.auth ? "same" : "conflict";
}
