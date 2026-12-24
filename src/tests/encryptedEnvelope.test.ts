import { describe, it, expect } from "vitest";
import { buildEnvelope, collapseIdFor } from "../encrypted-envelope";

const NOW = 1766000000000;

describe("buildEnvelope", () => {
  it("keeps only allowlisted fields and adds v and ts", () => {
    const json = JSON.parse(buildEnvelope({ type: 2, sat: 1500, address: "bc1qtest", txid: "aa", token: "T", os: "ios", level: "transactions", badge: 1, extra: "x" }, NOW).toString("utf8"));
    expect(json).toEqual({ v: 1, type: 2, ts: 1766000000, sat: 1500, address: "bc1qtest", txid: "aa" });
  });

  it("carries memo, hash and text", () => {
    expect(JSON.parse(buildEnvelope({ type: 1, sat: 5, hash: "bb", memo: "coffee" }, NOW).toString("utf8"))).toEqual({ v: 1, type: 1, ts: 1766000000, sat: 5, hash: "bb", memo: "coffee" });
    expect(JSON.parse(buildEnvelope({ type: 5, text: "hello" }, NOW).toString("utf8"))).toEqual({ v: 1, type: 5, ts: 1766000000, text: "hello" });
  });

  it("truncates a long memo without splitting a character", () => {
    const out = buildEnvelope({ type: 1, sat: 5, hash: "b".repeat(64), memo: "😀".repeat(400) }, NOW);
    expect(out.length).toBeLessThanOrEqual(511);
    const json = JSON.parse(out.toString("utf8"));
    expect(json.memo.length).toBeGreaterThan(0);
    expect(/^(😀)+$/u.test(json.memo)).toBe(true);
  });

  it("truncates a long text the same way", () => {
    expect(buildEnvelope({ type: 5, text: 'a"\\'.repeat(1000) }, NOW).length).toBeLessThanOrEqual(511);
  });
});

describe("collapseIdFor", () => {
  const auth = Buffer.alloc(16, 7);
  it("is a 64-char hex HMAC of txid, or of hash when there is no txid", () => {
    expect(collapseIdFor(auth, { txid: "aa" })).toMatch(/^[0-9a-f]{64}$/);
    expect(collapseIdFor(auth, { txid: "aa" })).toBe(collapseIdFor(auth, { txid: "aa", hash: "bb" }));
    expect(collapseIdFor(auth, { hash: "bb" })).not.toBe(collapseIdFor(auth, { txid: "aa" }));
  });
  it("differs per device and is absent without an id", () => {
    expect(collapseIdFor(Buffer.alloc(16, 8), { txid: "aa" })).not.toBe(collapseIdFor(auth, { txid: "aa" }));
    expect(collapseIdFor(auth, { type: 5, text: "x" })).toBeUndefined();
  });
});
