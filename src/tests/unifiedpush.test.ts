import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as http from "node:http";
import { AddressInfo } from "node:net";
import { sendWebPush } from "../unifiedpush";

describe("sendWebPush", () => {
  let server: http.Server;
  let endpoint: string;
  let received: { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer }[];
  let respond: (response: http.ServerResponse) => void;

  beforeEach(async () => {
    received = [];
    respond = (response) => response.writeHead(201).end();
    server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        received.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks) });
        respond(response);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/upABC?up=1`;
    process.env.UNIFIEDPUSH_ALLOW_PRIVATE = "1";
  });

  afterEach(async () => {
    delete process.env.UNIFIEDPUSH_ALLOW_PRIVATE;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("posts the raw ciphertext with the Web Push headers", async () => {
    const body = Buffer.alloc(614, 7);

    expect(await sendWebPush(endpoint, body, { topic: "c".repeat(32), authorization: "vapid t=a.b.c, k=d" })).toBe(201);

    expect(received).toHaveLength(1);
    expect(received[0].method).toBe("POST");
    expect(received[0].url).toBe("/upABC?up=1");
    expect(received[0].body.equals(body)).toBe(true);
    expect(received[0].headers).toMatchObject({
      "content-encoding": "aes128gcm",
      "content-length": "614",
      ttl: "86400",
      urgency: "high",
      topic: "c".repeat(32),
      authorization: "vapid t=a.b.c, k=d",
    });
  });

  it("omits the optional headers", async () => {
    await sendWebPush(endpoint, Buffer.from("x"));
    expect(received[0].headers.topic).toBeUndefined();
    expect(received[0].headers.authorization).toBeUndefined();
  });

  it("reports the status of a gone endpoint and does not follow redirects", async () => {
    respond = (response) => response.writeHead(410).end("gone");
    expect(await sendWebPush(endpoint, Buffer.from("x"))).toBe(410);

    respond = (response) => response.writeHead(302, { Location: endpoint }).end();
    expect(await sendWebPush(endpoint, Buffer.from("x"))).toBe(302);
    expect(received).toHaveLength(2);
  });

  it("gives up on an endpoint that does not answer in time", async () => {
    respond = () => {};
    await expect(sendWebPush(endpoint, Buffer.from("x"), { timeoutMs: 50 })).rejects.toThrow("timeout");
  });

  it("rejects when nothing listens", async () => {
    await new Promise((resolve) => server.close(resolve));
    await expect(sendWebPush(endpoint, Buffer.from("x"))).rejects.toThrow();
  });

  it("does not talk to private addresses unless the operator allows it", async () => {
    delete process.env.UNIFIEDPUSH_ALLOW_PRIVATE;
    await expect(sendWebPush(endpoint.replace("http:", "https:"), Buffer.from("x"))).rejects.toThrow("not allowed");
    await expect(sendWebPush(endpoint, Buffer.from("x"))).rejects.toThrow("not allowed");
    await expect(sendWebPush(endpoint.replace("http://127.0.0.1", "https://localhost"), Buffer.from("x"))).rejects.toThrow("private address");
    expect(received).toHaveLength(0);
  });
});
