import { describe, it, expect } from "vitest";
import { encryptWebPush, RECORD_SIZE } from "../webpush-encryption";

const b = (s: string) => Buffer.from(s, "base64url");
const UA_PUBLIC = b("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4");
const AUTH = b("BTBZMqHH6r4Tts7J_aSIgg");
const SALT = b("DGv6ra1nlYgDCS1FRnbzlw");
const AS_PRIVATE = b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw");

describe("encryptWebPush", () => {
  it("reproduces the RFC 8291 example", () => {
    const body = encryptWebPush(b("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"), UA_PUBLIC, AUTH, { salt: SALT, ephemeralPrivateKey: AS_PRIVATE });
    expect(body.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
    );
  });

  it("pads every message to the same length", () => {
    const short = encryptWebPush(Buffer.from("{}"), UA_PUBLIC, AUTH, { padTo: RECORD_SIZE });
    const long = encryptWebPush(Buffer.alloc(511, 0x61), UA_PUBLIC, AUTH, { padTo: RECORD_SIZE });
    expect(short.length).toBe(614);
    expect(long.length).toBe(614);
  });

  it("uses a fresh salt and key for each message", () => {
    const one = encryptWebPush(Buffer.from("{}"), UA_PUBLIC, AUTH, { padTo: RECORD_SIZE });
    const two = encryptWebPush(Buffer.from("{}"), UA_PUBLIC, AUTH, { padTo: RECORD_SIZE });
    expect(one.equals(two)).toBe(false);
  });

  it("rejects plaintext that does not fit and keys that are not curve points", () => {
    expect(() => encryptWebPush(Buffer.alloc(512), UA_PUBLIC, AUTH, { padTo: RECORD_SIZE })).toThrow();
    expect(() => encryptWebPush(Buffer.from("{}"), Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]), AUTH, { padTo: RECORD_SIZE })).toThrow();
  });
});
