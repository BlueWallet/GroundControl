import { createHash } from "node:crypto";
import { lookup } from "node:dns";
import { BlockList, isIP } from "node:net";

export const ENDPOINT_MAX_LENGTH = 1000;

// a UnifiedPush endpoint is a URL picked by whoever registers it. without this list anybody
// could make the server send requests into its own network
const PRIVATE = new BlockList();
for (const [network, prefix] of <[string, number][]>[
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
]) {
  PRIVATE.addSubnet(network, prefix, "ipv4");
}
// IPv6 has too many ways back into a private network (loopback, link-local, tunnels, NAT64, IPv4-compatible forms)
// to list them all, so only global unicast is let through, minus the ranges in it that are tunnels or not routable
const IPV4_MAPPED = new BlockList();
IPV4_MAPPED.addSubnet("::ffff:0:0", 96, "ipv6");
const GLOBAL_UNICAST = new BlockList();
GLOBAL_UNICAST.addSubnet("2000::", 3, "ipv6");
for (const [network, prefix] of <[string, number][]>[
  ["2001::", 23], // Teredo and other special purpose
  ["2001:db8::", 32],
  ["2002::", 16], // 6to4
  ["3fff::", 20],
]) {
  PRIVATE.addSubnet(network, prefix, "ipv6");
}

/** Self-hosters who keep everything in their own network turn the protection off. */
export function privateEndpointsAllowed(): boolean {
  return !!process.env.UNIFIEDPUSH_ALLOW_PRIVATE;
}

export function isPrivateAddress(ip: string): boolean {
  const family = isIP(ip);
  if (!family) return true;
  if (family === 4) return PRIVATE.check(ip, "ipv4");
  // an IPv4-mapped address is checked against the IPv4 list
  return PRIVATE.check(ip, "ipv6") || !(GLOBAL_UNICAST.check(ip, "ipv6") || IPV4_MAPPED.check(ip, "ipv6"));
}

/** Checks everything that can be checked without resolving the host name. */
export function endpointUrlAllowed(url: URL): boolean {
  if (url.username || url.password) return false;
  if (privateEndpointsAllowed()) return url.protocol === "https:" || url.protocol === "http:";
  if (url.protocol !== "https:") return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  return !isIP(host) || !isPrivateAddress(host);
}

/**
 * The endpoint is up to 1000 bytes and does not fit the token columns, so its SHA-256 serves as the token.
 * The app computes the hash; here we only check that it is the hash of this endpoint.
 */
export function parseEndpoint(endpoint: unknown, token: string): string | null {
  // printable ASCII only: what is stored and hashed must be exactly what the request goes to
  if (typeof endpoint !== "string" || endpoint.length > ENDPOINT_MAX_LENGTH || !/^[\x21-\x7e]+$/.test(endpoint)) return null;
  if (createHash("sha256").update(endpoint).digest("hex") !== token) return null;
  try {
    return endpointUrlAllowed(new URL(endpoint)) ? endpoint : null;
  } catch (_) {
    return null;
  }
}

/**
 * Drop-in for `dns.lookup` in `http.request`. The check is done on the very address the socket
 * connects to, so a name that resolves to a public address first and to a private one later does not pass.
 */
export function guardedLookup(hostname: string, options: any, callback: (error: Error | null, address?: any, family?: number) => void): void {
  lookup(hostname, options, (error, address: any, family) => {
    if (error) return callback(error);
    const addresses: string[] = Array.isArray(address) ? address.map((entry) => entry.address) : [address];
    if (addresses.some(isPrivateAddress)) return callback(new Error(`${hostname} resolves to a private address`));
    callback(null, address, family);
  });
}
