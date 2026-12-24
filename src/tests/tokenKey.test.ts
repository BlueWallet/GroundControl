import { describe, it, expect, vi } from "vitest";
import { parseEncKey, registerTokenKey } from "../token-key";

const P256DH = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
const KEY = { v: 1 as const, p256dh: P256DH, auth: AUTH };

describe("parseEncKey", () => {
  it("accepts a well-formed key", () => {
    expect(parseEncKey({ v: 1, p256dh: P256DH, auth: AUTH })).toEqual(KEY);
  });
  it("rejects anything else", () => {
    expect(parseEncKey(undefined)).toBeNull();
    expect(parseEncKey({ v: 2, p256dh: P256DH, auth: AUTH })).toBeNull();
    expect(parseEncKey({ v: 1, p256dh: P256DH.slice(1), auth: AUTH })).toBeNull();
    expect(parseEncKey({ v: 1, p256dh: "A" + P256DH.slice(1), auth: AUTH })).toBeNull(); // first byte is not 0x04
    expect(parseEncKey({ v: 1, p256dh: P256DH, auth: AUTH + "A" })).toBeNull();
    expect(parseEncKey({ v: 1, p256dh: P256DH.replace("_", "/"), auth: AUTH })).toBeNull();
    expect(parseEncKey({ v: 1, p256dh: P256DH.slice(0, -2) + "A4", auth: AUTH })).toBeNull(); // not on the curve
  });
});

describe("registerTokenKey", () => {
  const dup = Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
  it("stores the first key", async () => {
    const repo = { insert: vi.fn().mockResolvedValue({}), findOneBy: vi.fn() };
    expect(await registerTokenKey(repo, "T", "ios", KEY)).toBe("stored");
    expect(repo.insert).toHaveBeenCalledWith({ token: "T", os: "ios", v: 1, p256dh: P256DH, auth: AUTH });
  });
  it("stores the UnifiedPush endpoint next to the key", async () => {
    const repo = { insert: vi.fn().mockResolvedValue({}), findOneBy: vi.fn() };
    await registerTokenKey(repo, "T", "unifiedpush", KEY, "https://ntfy.sh/up1");
    expect(repo.insert.mock.calls[0][0].endpoint).toBe("https://ntfy.sh/up1");
  });

  it("treats the identical key as already stored", async () => {
    const repo = { insert: vi.fn().mockRejectedValue(dup), findOneBy: vi.fn().mockResolvedValue({ ...KEY }) };
    expect(await registerTokenKey(repo, "T", "ios", KEY)).toBe("same");
  });
  it("reports a conflict for a different key or a different auth", async () => {
    const repo = { insert: vi.fn().mockRejectedValue(dup), findOneBy: vi.fn().mockResolvedValue({ ...KEY, auth: "AAAAAAAAAAAAAAAAAAAAAA" }) };
    expect(await registerTokenKey(repo, "T", "ios", KEY)).toBe("conflict");
  });
  it("lets exactly one of two racing registrations win", async () => {
    const rows: any[] = [];
    const repo = {
      insert: vi.fn(async (row: any) => {
        if (rows.length) throw dup;
        rows.push(row);
      }),
      findOneBy: vi.fn(async () => rows[0]),
    };
    const results = await Promise.all([registerTokenKey(repo, "T", "ios", KEY), registerTokenKey(repo, "T", "ios", { ...KEY, auth: "AAAAAAAAAAAAAAAAAAAAAA" })]);
    expect(results.sort()).toEqual(["conflict", "stored"]);
  });
  it("propagates other database errors", async () => {
    const repo = { insert: vi.fn().mockRejectedValue(new Error("boom")), findOneBy: vi.fn() };
    await expect(registerTokenKey(repo, "T", "ios", KEY)).rejects.toThrow("boom");
  });
});
