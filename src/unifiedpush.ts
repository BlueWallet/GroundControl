import * as http from "node:http";
import * as https from "node:https";
import { endpointUrlAllowed, guardedLookup, privateEndpointsAllowed } from "./endpoint-guard";

/**
 * Delivers one RFC 8291 message to a Web Push endpoint (RFC 8030), which is what a UnifiedPush distributor gives the app.
 * Resolves with the HTTP status. Rejects when the endpoint is not allowed, unreachable or too slow. Redirects are not followed.
 */
export function sendWebPush(endpoint: string, body: Buffer, opts: { topic?: string; authorization?: string; timeoutMs?: number } = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint);
    if (!endpointUrlAllowed(url)) return reject(new Error("endpoint is not allowed"));

    const headers: Record<string, string | number> = {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      "Content-Length": body.length,
      TTL: 86400,
      Urgency: "high",
    };
    if (opts.topic) headers.Topic = opts.topic;
    if (opts.authorization) headers.Authorization = opts.authorization;

    const options = { method: "POST", headers, agent: false, lookup: privateEndpointsAllowed() ? undefined : guardedLookup };
    const request = (url.protocol === "http:" ? http : https).request(url, options, (response) => {
      resolve(response.statusCode);
      response.resume();
    });
    // covers everything from the DNS lookup to the last byte of the response
    const timer = setTimeout(() => request.destroy(new Error("timeout")), opts.timeoutMs ?? 5000);
    request.on("error", reject);
    request.on("close", () => clearTimeout(timer));
    request.end(body);
  });
}
