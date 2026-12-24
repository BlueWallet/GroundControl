import { createECDH, createPrivateKey, KeyObject, sign } from "node:crypto";

type Keys = { publicKey: string; privateKey: KeyObject };
let cached: { source: string; keys?: Keys };

function load(source: string): Keys | undefined {
  const d = Buffer.from(source, "base64url");
  if (d.length !== 32) return undefined;
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(d);
    const point = ecdh.getPublicKey();
    const jwk = { kty: "EC", crv: "P-256", d: d.toString("base64url"), x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") };
    return { publicKey: point.toString("base64url"), privateKey: createPrivateKey({ key: jwk, format: "jwk" }) };
  } catch (_) {
    return undefined; // 32 bytes that are not a private key of this curve
  }
}

/** `VAPID_PRIVATE_KEY` is the raw 32-byte P-256 private key in base64url, the format every Web Push tool generates. */
function keys(): Keys | undefined {
  const source = process.env.VAPID_PRIVATE_KEY;
  if (!source) return undefined;
  if (cached?.source !== source) cached = { source, keys: load(source) };
  return cached.keys;
}

/** The app hands this to the distributor at registration; the push server then accepts messages only from us. */
export function vapidPublicKey(): string | undefined {
  return keys()?.publicKey;
}

/** `Authorization` header value of RFC 8292. */
export function vapidAuthorization(endpoint: string, nowMs: number): string | undefined {
  const vapid = keys();
  if (!vapid) return undefined;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims: Record<string, unknown> = { aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600 };
  if (process.env.VAPID_SUBJECT) claims.sub = process.env.VAPID_SUBJECT;
  const unsigned = encode({ typ: "JWT", alg: "ES256" }) + "." + encode(claims);
  const signature = sign("sha256", Buffer.from(unsigned), { key: vapid.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `vapid t=${unsigned}.${signature}, k=${vapid.publicKey}`;
}
