import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { anyTransportEnabled, transportConfigError, transportEnabled } from "../transports";

const APNS = { APNS_P8: "aa", APNS_P8_KID: "kid", APPLE_TEAM_ID: "team", APNS_TOPIC: "io.example" };
const GOOGLE = { GOOGLE_KEY_FILE: "aa", GOOGLE_PROJECT_ID: "project" };
const originalEnv = { ...process.env };

describe("transports", () => {
  beforeEach(() => {
    for (const name of Object.keys({ ...APNS, ...GOOGLE })) delete process.env[name];
  });
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("has nothing enabled without keys", () => {
    expect(anyTransportEnabled()).toBe(false);
  });

  it("refuses a transport that is set up only in part", () => {
    expect(transportConfigError()).toBe("no push transport is configured");

    Object.assign(process.env, GOOGLE);
    expect(transportConfigError()).toBeUndefined();

    Object.assign(process.env, APNS);
    delete process.env.APNS_TOPIC;
    delete process.env.APNS_P8;
    expect(transportConfigError()).toBe("ios transport is missing APNS_P8, APNS_TOPIC");
  });

  it("enables only the transport whose keys are set", () => {
    Object.assign(process.env, GOOGLE);
    expect(transportEnabled("android")).toBe(true);
    expect(transportEnabled("ios")).toBe(false);
    expect(anyTransportEnabled()).toBe(true);
  });

  it("needs every variable of a transport", () => {
    Object.assign(process.env, APNS);
    expect(transportEnabled("ios")).toBe(true);
    delete process.env.APNS_TOPIC;
    expect(transportEnabled("ios")).toBe(false);
  });

  it("knows no other transports", () => {
    Object.assign(process.env, APNS, GOOGLE);
    expect(transportEnabled("windows")).toBe(false);
    expect(transportEnabled("constructor")).toBe(false);
    expect(transportEnabled(undefined)).toBe(false);
  });
});
