import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createECDH, createPublicKey, verify } from "node:crypto";
import { vapidAuthorization, vapidPublicKey } from "../vapid";

const NOW = 1766000000000;

describe("vapid", () => {
  let publicKey: Buffer;

  beforeEach(() => {
    const ecdh = createECDH("prime256v1");
    publicKey = ecdh.generateKeys();
    process.env.VAPID_PRIVATE_KEY = ecdh.getPrivateKey().toString("base64url");
  });
  afterEach(() => {
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
  });

  it("is off without a key", () => {
    delete process.env.VAPID_PRIVATE_KEY;
    expect(vapidPublicKey()).toBeUndefined();
    expect(vapidAuthorization("https://ntfy.sh/up", NOW)).toBeUndefined();
  });

  it("is off with a key that is not a P-256 private key", () => {
    for (const key of ["garbage", Buffer.alloc(32, 0xff).toString("base64url"), Buffer.alloc(32).toString("base64url"), Buffer.alloc(33, 1).toString("base64url")]) {
      process.env.VAPID_PRIVATE_KEY = key;
      expect(vapidPublicKey(), key).toBeUndefined();
      expect(vapidAuthorization("https://ntfy.sh/up", NOW), key).toBeUndefined();
    }
  });

  it("derives the public key the app gives to the distributor", () => {
    expect(vapidPublicKey()).toBe(publicKey.toString("base64url"));
    expect(vapidPublicKey()).toHaveLength(87);
  });

  it("signs a token for the origin of the endpoint that verifies with the public key", () => {
    process.env.VAPID_SUBJECT = "mailto:ops@example.com";
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(vapidAuthorization("https://ntfy.sh:8443/upABC?up=1", NOW));
    const [header, claims, signature] = token.split(".");

    expect(key).toBe(publicKey.toString("base64url"));
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ aud: "https://ntfy.sh:8443", exp: 1766000000 + 12 * 3600, sub: "mailto:ops@example.com" });

    const jwk = { kty: "EC", crv: "P-256", x: publicKey.subarray(1, 33).toString("base64url"), y: publicKey.subarray(33).toString("base64url") };
    const verified = verify("sha256", Buffer.from(header + "." + claims), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
    expect(verified).toBe(true);
  });

  it("leaves the subject out when it is not configured", () => {
    const claims = vapidAuthorization("https://ntfy.sh/up", NOW).split(".")[1];
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ aud: "https://ntfy.sh", exp: 1766000000 + 12 * 3600 });
  });
});
