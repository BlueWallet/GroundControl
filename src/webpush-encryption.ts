import { createCipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";

/** Every notification is padded to this many bytes before encryption, so the ciphertext length says nothing about its content. */
export const RECORD_SIZE = 512;

function hkdf(salt: Buffer, ikm: Buffer, info: Buffer, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", ikm, salt, info, length));
}

/**
 * Message Encryption for Web Push (RFC 8291) in a single `aes128gcm` record (RFC 8188).
 * `salt` and `ephemeralPrivateKey` are for the RFC test vector only.
 *
 * @throws if `p256dh` is not a P-256 point or the plaintext does not fit `padTo`
 */
export function encryptWebPush(plaintext: Buffer, p256dh: Buffer, auth: Buffer, opts: { padTo?: number; salt?: Buffer; ephemeralPrivateKey?: Buffer } = {}): Buffer {
  const padTo = opts.padTo ?? plaintext.length + 1;
  if (plaintext.length + 1 > padTo) throw new Error("plaintext does not fit the record");

  const ecdh = createECDH("prime256v1");
  if (opts.ephemeralPrivateKey) ecdh.setPrivateKey(opts.ephemeralPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(p256dh);

  const salt = opts.salt ?? randomBytes(16);
  const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from("WebPush: info\0"), p256dh, asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);

  // 0x02 marks the last (and only) record; the rest is zero padding
  const record = Buffer.alloc(padTo);
  plaintext.copy(record);
  record[plaintext.length] = 2;

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(4096, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, cipher.update(record), cipher.final(), cipher.getAuthTag()]);
}
