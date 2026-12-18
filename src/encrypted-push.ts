import { buildEnvelope, collapseIdFor } from "./encrypted-envelope";
import { encryptWebPush, RECORD_SIZE } from "./webpush-encryption";
import { notificationPayloadIsSendable } from "./notification-payload";

type EncryptedPush = { body: Buffer; collapseId?: string };

/**
 * Turns a queued notification into what may leave the server for a token that has a key.
 * Never throws: `null` means "could not encrypt", and the caller must not fall back to the plain content.
 */
export function prepareEncryptedPush(payload: Record<string, unknown>, key: { p256dh: string; auth: string }, nowMs: number): EncryptedPush | null {
  try {
    const auth = Buffer.from(key.auth, "base64url");
    const body = encryptWebPush(buildEnvelope(payload, nowMs), Buffer.from(key.p256dh, "base64url"), auth, { padTo: RECORD_SIZE });
    return { body, collapseId: collapseIdFor(auth, payload) };
  } catch (error) {
    console.error("could not encrypt notification:", error?.message);
    return null;
  }
}

/**
 * Decides what a token gets: the ciphertext, a notification for the plain path, or nothing (`null`).
 * A token that has a key never gets its content through the plain path; when encryption is not possible
 * it gets the same contentless message as a token that asked for `redacted`.
 */
export function planDelivery(payload: Record<string, unknown>, redacted: boolean, key: { p256dh: string; auth: string } | null, nowMs: number): { encrypted: EncryptedPush } | { plain: Record<string, unknown> } | null {
  const generic = { type: 5, text: "You have a new notification", token: payload.token, os: payload.os, level: "transactions" };
  if (redacted) return { plain: generic };
  if (!key) return { plain: payload };
  if (!notificationPayloadIsSendable(payload)) return null;
  const encrypted = prepareEncryptedPush(payload, key, nowMs);
  return encrypted ? { encrypted } : { plain: generic };
}
