import { describe, it, expect } from "vitest";
import { createECDH, createDecipheriv, hkdfSync } from "node:crypto";
import { planDelivery, prepareEncryptedPush } from "../encrypted-push";

// ключи устройства из примера RFC 8291
const UA_PRIVATE = Buffer.from("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94", "base64url");
const KEY = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
const NOW = 1766000000000;

// независимая расшифровка: так же будут делать Swift и Kotlin
function decrypt(body: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const asPublic = body.subarray(21, 86);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(UA_PRIVATE);
  const hkdf = (s: Buffer, ikm: Buffer, info: Buffer, len: number) => Buffer.from(hkdfSync("sha256", ikm, s, info, len));
  const ikm = hkdf(Buffer.from(KEY.auth, "base64url"), ecdh.computeSecret(asPublic), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPublic]), 32);
  const d = createDecipheriv("aes-128-gcm", hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12));
  d.setAuthTag(body.subarray(body.length - 16));
  const record = Buffer.concat([d.update(body.subarray(86, body.length - 16)), d.final()]);
  return record.subarray(0, record.lastIndexOf(2));
}

describe("prepareEncryptedPush", () => {
  it("produces a fixed-size body that decrypts to the envelope", () => {
    const push = prepareEncryptedPush({ type: 2, sat: 1500, address: "bc1qtest", txid: "aa", token: "T", os: "ios" }, KEY, NOW)!;
    expect(push.body).toHaveLength(614);
    expect(JSON.parse(decrypt(push.body).toString("utf8"))).toEqual({ v: 1, type: 2, ts: 1766000000, sat: 1500, address: "bc1qtest", txid: "aa" });
    expect(push.collapseId).toMatch(/^[0-9a-f]{64}$/);
  });

  it("has the same size for a tiny and a huge payload", () => {
    const small = prepareEncryptedPush({ type: 5, text: "x" }, KEY, NOW)!;
    const big = prepareEncryptedPush({ type: 1, sat: 5, hash: "b".repeat(64), memo: "😀".repeat(400) }, KEY, NOW)!;
    expect(small.body).toHaveLength(614);
    expect(big.body).toHaveLength(614);
    expect(small.collapseId).toBeUndefined();
  });

  it("returns null when the fixed fields alone do not fit the record", () => {
    expect(prepareEncryptedPush({ type: 2, sat: 1, address: "a".repeat(600), txid: "t" }, KEY, NOW)).toBeNull();
  });

  it("returns null instead of throwing when the stored key is not a curve point", () => {
    const bad = { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url"), auth: KEY.auth };
    expect(prepareEncryptedPush({ type: 2, sat: 1, address: "a", txid: "t" }, bad, NOW)).toBeNull();
  });
});

describe("planDelivery", () => {
  const payload = { type: 2, sat: 1500, address: "bc1qtest", txid: "aa", token: "T", os: "ios", level: "transactions" };
  const generic = { type: 5, text: "You have a new notification", token: "T", os: "ios", level: "transactions" };
  const badKey = { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url"), auth: KEY.auth };

  it("leaves a token without a key on the plain path", () => {
    expect(planDelivery(payload, false, null, NOW)).toEqual({ plain: payload });
  });

  it("encrypts for a token with a key", () => {
    const delivery: any = planDelivery(payload, false, KEY, NOW);
    expect(delivery.plain).toBeUndefined();
    expect(JSON.parse(decrypt(delivery.encrypted.body).toString("utf8")).address).toBe("bc1qtest");
  });

  it("sends the contentless message when redacted, with or without a key", () => {
    expect(planDelivery(payload, true, null, NOW)).toEqual({ plain: generic });
    expect(planDelivery(payload, true, KEY, NOW)).toEqual({ plain: generic });
  });

  it("never puts the content of a keyed token on the plain path when encryption fails", () => {
    expect(planDelivery(payload, false, badKey, NOW)).toEqual({ plain: generic });
    expect(planDelivery({ ...payload, address: "a".repeat(600) }, false, KEY, NOW)).toEqual({ plain: generic });
  });

  it("drops a malformed notification for a keyed token", () => {
    expect(planDelivery({ type: 2, sat: 1, txid: "aa", token: "T", os: "ios" }, false, KEY, NOW)).toBeNull();
  });

  describe("for UnifiedPush, which has no plain path", () => {
    const upPayload = { ...payload, os: "unifiedpush" };

    it("encrypts the content", () => {
      const delivery: any = planDelivery(upPayload, false, KEY, NOW);
      expect(JSON.parse(decrypt(delivery.encrypted.body).toString("utf8")).address).toBe("bc1qtest");
    });

    it("encrypts the contentless message when redacted", () => {
      const delivery: any = planDelivery(upPayload, true, KEY, NOW);
      expect(JSON.parse(decrypt(delivery.encrypted.body).toString("utf8"))).toEqual({ v: 1, type: 5, ts: 1766000000, text: "You have a new notification" });
    });

    it("sends nothing without a key or when encryption fails", () => {
      expect(planDelivery(upPayload, false, null, NOW)).toBeNull();
      expect(planDelivery(upPayload, true, null, NOW)).toBeNull();
      expect(planDelivery(upPayload, false, badKey, NOW)).toBeNull();
    });
  });
});
