import { createHmac } from "node:crypto";
import { RECORD_SIZE } from "./webpush-encryption";

const FIELDS = ["sat", "address", "txid", "hash", "memo", "text"];

/**
 * JSON that goes inside the ciphertext. Only allowlisted fields of the queued payload get in,
 * and `memo`/`text` are cut so the result always fits one record.
 */
export function buildEnvelope(payload: Record<string, unknown>, nowMs: number): Buffer {
  const envelope: Record<string, unknown> = { v: 1, type: payload.type, ts: Math.floor(nowMs / 1000) };
  for (const field of FIELDS) {
    if (typeof payload[field] !== "undefined" && payload[field] !== null) envelope[field] = payload[field];
  }

  let json = Buffer.from(JSON.stringify(envelope));
  for (const field of ["memo", "text"]) {
    if (json.length < RECORD_SIZE) break;
    // Array.from splits by code point, so a character is never cut in half
    const chars = Array.from(String(envelope[field] ?? ""));
    while (json.length >= RECORD_SIZE && chars.length > 0) {
      // a character is at most 6 bytes of JSON, so dropping this many never cuts more than needed
      chars.length -= Math.min(chars.length, Math.ceil((json.length - RECORD_SIZE + 1) / 6));
      envelope[field] = chars.join("");
      json = Buffer.from(JSON.stringify(envelope));
    }
  }
  if (json.length >= RECORD_SIZE) throw new Error("envelope does not fit the record");
  return json;
}

/** Lets APNS collapse repeats of one event without telling it which transaction that is. */
export function collapseIdFor(auth: Buffer, payload: Record<string, unknown>): string | undefined {
  const id = payload.txid ?? payload.hash;
  if (typeof id !== "string" || !id) return undefined;
  return createHmac("sha256", auth).update(id).digest("hex");
}
