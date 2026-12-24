import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { guardedLookup, isPrivateAddress, parseEndpoint } from "../endpoint-guard";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const ENDPOINT = "https://ntfy.sh/upABCDEF123456?up=1";

afterEach(() => {
  delete process.env.UNIFIEDPUSH_ALLOW_PRIVATE;
});

describe("isPrivateAddress", () => {
  it("recognises private, loopback and link-local addresses", () => {
    for (const ip of [
      "10.1.2.3",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "::ffff:7f00:1",
      "::7f00:1",
      "::ffff:0:7f00:1",
      "64:ff9b::7f00:1",
      "64:ff9b:1::7f00:1",
      "2002:7f00:1::",
      "2001:0:1::1",
      "2001:db8::1",
      "fec0::1",
      "ff02::1",
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("lets public addresses through", () => {
    for (const ip of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001::200e", "::ffff:8.8.8.8"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("treats what is not an address as private", () => {
    expect(isPrivateAddress("example.com")).toBe(true);
  });
});

describe("parseEndpoint", () => {
  it("accepts an https endpoint whose hash is the token", () => {
    expect(parseEndpoint(ENDPOINT, sha256(ENDPOINT))).toBe(ENDPOINT);
  });

  it("rejects an endpoint that does not hash to the token", () => {
    expect(parseEndpoint(ENDPOINT, sha256(ENDPOINT + "x"))).toBeNull();
    expect(parseEndpoint(ENDPOINT, sha256(ENDPOINT).toUpperCase())).toBeNull();
  });

  it("rejects what cannot be delivered to safely", () => {
    for (const endpoint of [
      "http://ntfy.sh/up",
      "https://user:pw@ntfy.sh/up",
      "https://127.0.0.1/up",
      "https://0x7f.1/up",
      "https://[::1]/up",
      "https://[::ffff:10.0.0.1]/up",
      "https://[::7f00:1]/up",
      "ftp://ntfy.sh/up",
      "not a url",
      "https://ntfy.sh/up\n",
      "https://ntfy.sh/\u00fcp",
      "https://ntfy.sh/" + "a".repeat(1000),
    ]) {
      expect(parseEndpoint(endpoint, sha256(endpoint)), endpoint).toBeNull();
    }
    expect(parseEndpoint(undefined, sha256(""))).toBeNull();
    expect(parseEndpoint({ toString: () => ENDPOINT }, sha256(ENDPOINT))).toBeNull();
  });

  it("accepts plain http and private addresses when the operator allows them", () => {
    process.env.UNIFIEDPUSH_ALLOW_PRIVATE = "1";
    expect(parseEndpoint("http://192.168.1.5:8080/up", sha256("http://192.168.1.5:8080/up"))).toBe("http://192.168.1.5:8080/up");
    expect(parseEndpoint("https://user:pw@ntfy.sh/up", sha256("https://user:pw@ntfy.sh/up"))).toBeNull();
  });
});

describe("guardedLookup", () => {
  it("refuses a name that resolves to a private address", async () => {
    const error = await new Promise((resolve) => guardedLookup("localhost", { all: true }, resolve));
    expect(String(error)).toContain("private address");
  });
});
